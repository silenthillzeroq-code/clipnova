/**
 * E2E Integration Test Suite for Clipnova
 * ========================================
 * Run against the live Tauri app using webview JS context.
 * Execute via Tauri MCP: webview_execute_js
 *
 * This tests the real Rust backend through actual invoke() calls,
 * verifying that the frontend ↔ backend bridge works correctly.
 */

const { invoke } = window.__TAURI__.core;

const results = [];
let passed = 0;
let failed = 0;

async function test(name, fn) {
    try {
        await fn();
        passed++;
        results.push({ name, status: '✅ PASS' });
    } catch (e) {
        failed++;
        results.push({ name, status: '❌ FAIL', error: e.message || String(e) });
    }
}

function assert(condition, message) {
    if (!condition) throw new Error(message || 'Assertion failed');
}

function assertEqual(actual, expected, message) {
    if (actual !== expected)
        throw new Error(message || `Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

// ─── Actual Tests ───

await test('invoke: get_clips returns array', async () => {
    const clips = await invoke('get_clips', { limit: 10, offset: 0 });
    assert(Array.isArray(clips), 'get_clips should return an array');
});

await test('invoke: get_stats returns valid stats', async () => {
    const stats = await invoke('get_stats');
    assert(typeof stats.total === 'number', 'total should be number');
    assert(typeof stats.today === 'number', 'today should be number');
    assert(typeof stats.text_count === 'number', 'text_count should be number');
    assert(typeof stats.image_count === 'number', 'image_count should be number');
    assert(stats.total >= 0, 'total should be >= 0');
});

await test('invoke: search_clips works', async () => {
    const results = await invoke('search_clips', { query: 'test', limit: 10 });
    assert(Array.isArray(results), 'search should return array');
});

await test('invoke: list_collections works', async () => {
    const colls = await invoke('list_collections');
    assert(Array.isArray(colls), 'should return array');
});

await test('invoke: list_snippets works', async () => {
    const snippets = await invoke('list_snippets');
    assert(Array.isArray(snippets), 'should return array');
});

await test('invoke: get_ai_config works', async () => {
    const config = await invoke('get_ai_config');
    assert(typeof config === 'object', 'should return object');
});

await test('invoke: get_daily_counts works', async () => {
    const counts = await invoke('get_daily_counts', { days: 7 });
    assert(Array.isArray(counts), 'should return array');
});

// Create → Read → Update → Delete cycle
await test('invoke: full CRUD cycle on snippet', async () => {
    // Create
    const id = await invoke('create_snippet', {
        title: '__E2E_TEST_SNIPPET__',
        content: 'Test content from E2E',
        category: 'test'
    });
    assert(typeof id === 'string' && id.length > 0, 'create should return ID');

    // Read
    const snippets = await invoke('list_snippets');
    const found = snippets.find(s => s.id === id);
    assert(found, 'created snippet should be in list');
    assertEqual(found.title, '__E2E_TEST_SNIPPET__');

    // Update
    await invoke('update_snippet', {
        id, title: '__E2E_UPDATED__', content: 'Updated', category: 'test', isFavorite: true
    });
    const updated = (await invoke('list_snippets')).find(s => s.id === id);
    assertEqual(updated.title, '__E2E_UPDATED__');

    // Delete
    await invoke('delete_snippet', { id });
    const afterDelete = (await invoke('list_snippets')).find(s => s.id === id);
    assert(!afterDelete, 'snippet should be gone after delete');
});

// Collection CRUD
await test('invoke: full CRUD cycle on collection', async () => {
    const id = await invoke('create_collection', { name: '__E2E_COLL__' });
    assert(typeof id === 'string', 'should return collection ID');

    const colls = await invoke('list_collections');
    const found = colls.find(c => c[0] === id);
    assert(found, 'collection should be in list');

    await invoke('delete_collection', { id });
    const after = await invoke('list_collections');
    assert(!after.find(c => c[0] === id), 'collection should be deleted');
});

// Test theme store persistence
await test('localStorage: theme persists', async () => {
    const stored = localStorage.getItem('clipnova-theme');
    assert(typeof stored === 'string' && stored.length > 0, 'theme should be stored');
});

// Test i18n is loaded
await test('i18n: translations loaded', async () => {
    const locale = localStorage.getItem('clipnova-locale') || 'ru';
    assert(['ru', 'en', 'de', 'fr', 'es', 'ja', 'zh', 'uk'].includes(locale),
        `locale "${locale}" should be valid`);
});

// UI elements exist
await test('DOM: sidebar exists', async () => {
    const sidebar = document.querySelector('.left-rail, [class*="sidebar"], [class*="rail"]');
    assert(sidebar, 'sidebar element should exist');
});

await test('DOM: topbar exists', async () => {
    const topbar = document.querySelector('.topbar, [class*="topbar"], [class*="header"]');
    assert(topbar, 'topbar element should exist');
});

// Performance test: invoke latency
await test('perf: get_clips latency < 500ms', async () => {
    const t0 = performance.now();
    await invoke('get_clips', { limit: 100, offset: 0 });
    const ms = performance.now() - t0;
    assert(ms < 500, `get_clips took ${ms.toFixed(0)}ms, expected < 500ms`);
});

await test('perf: search_clips latency < 500ms', async () => {
    const t0 = performance.now();
    await invoke('search_clips', { query: 'a', limit: 100 });
    const ms = performance.now() - t0;
    assert(ms < 500, `search took ${ms.toFixed(0)}ms, expected < 500ms`);
});

await test('perf: get_stats latency < 200ms', async () => {
    const t0 = performance.now();
    await invoke('get_stats');
    const ms = performance.now() - t0;
    assert(ms < 200, `get_stats took ${ms.toFixed(0)}ms, expected < 200ms`);
});

// Return results
return {
    total: passed + failed,
    passed,
    failed,
    results
};
