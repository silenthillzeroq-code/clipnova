import { describe, it, expect, beforeEach, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import type { Clip } from '../lib/types';

// Helper: create a mock clip
function mockClip(overrides: Partial<Clip> = {}): Clip {
    const id = overrides.id ?? crypto.randomUUID();
    return {
        id,
        content: `Content for ${id}`,
        content_type: 'text',
        content_hash: `hash_${id}`,
        created_at: Date.now() / 1000,
        updated_at: Date.now() / 1000,
        pinned: false,
        favorited: false,
        privacy_flag: false,
        deleted: false,
        source_app: 'test',
        source_url: null,
        source_title: null,
        ai_category: null,
        ai_summary: null,
        code_language: null,
        file_name: null,
        file_size: null,
        tags: [],
        ...overrides,
    };
}

// Helper: generate N clips
function generateClips(n: number): Clip[] {
    return Array.from({ length: n }, (_, i) =>
        mockClip({ id: `clip-${i}`, content: `Clip content #${i} — ${'x'.repeat(100)}` })
    );
}

// We need to import useClipStore AFTER mocks are set up
// The store uses api.* functions which call invoke
async function getClipStore() {
    const mod = await import('../store/clipStore');
    return mod.useClipStore;
}

describe('clipStore — Core Operations', () => {
    let useClipStore: Awaited<ReturnType<typeof getClipStore>>;

    beforeEach(async () => {
        vi.resetModules();
        vi.mocked(invoke).mockReset();
        useClipStore = await getClipStore();
        // Reset store state
        useClipStore.setState({
            clips: [],
            stats: null,
            loading: false,
            searchQuery: '',
            contentTypeFilter: null,
            selectedClipId: null,
            selectedIds: new Set(),
        });
    });

    it('addClip adds a new clip at the beginning', () => {
        const clip = mockClip({ id: 'test-1' });
        useClipStore.getState().addClip(clip);
        expect(useClipStore.getState().clips).toHaveLength(1);
        expect(useClipStore.getState().clips[0].id).toBe('test-1');
    });

    it('addClip deduplicates by ID', () => {
        const clip1 = mockClip({ id: 'dup-id', content: 'v1' });
        const clip2 = mockClip({ id: 'dup-id', content: 'v2' });
        useClipStore.getState().addClip(clip1);
        useClipStore.getState().addClip(clip2);
        expect(useClipStore.getState().clips).toHaveLength(1);
        expect(useClipStore.getState().clips[0].content).toBe('v2');
    });

    it('addClip keeps newest first', () => {
        const c1 = mockClip({ id: 'old' });
        const c2 = mockClip({ id: 'new' });
        useClipStore.getState().addClip(c1);
        useClipStore.getState().addClip(c2);
        expect(useClipStore.getState().clips[0].id).toBe('new');
        expect(useClipStore.getState().clips[1].id).toBe('old');
    });

    it('setSelectedClipId selects a clip', () => {
        useClipStore.getState().setSelectedClipId('abc');
        expect(useClipStore.getState().selectedClipId).toBe('abc');
    });

    it('setSelectedClipId(null) deselects', () => {
        useClipStore.getState().setSelectedClipId('abc');
        useClipStore.getState().setSelectedClipId(null);
        expect(useClipStore.getState().selectedClipId).toBeNull();
    });

    it('toggleSelected adds and removes from selection set', () => {
        useClipStore.getState().toggleSelected('a');
        expect(useClipStore.getState().selectedIds.has('a')).toBe(true);
        useClipStore.getState().toggleSelected('a');
        expect(useClipStore.getState().selectedIds.has('a')).toBe(false);
    });

    it('clearSelection empties the selection', () => {
        useClipStore.getState().toggleSelected('a');
        useClipStore.getState().toggleSelected('b');
        useClipStore.getState().clearSelection();
        expect(useClipStore.getState().selectedIds.size).toBe(0);
    });

    it('deleteClip removes from local state and calls API', async () => {
        vi.mocked(invoke).mockResolvedValue(undefined);
        const clip = mockClip({ id: 'del-1' });
        useClipStore.getState().addClip(clip);
        await useClipStore.getState().deleteClip('del-1');
        expect(useClipStore.getState().clips).toHaveLength(0);
    });

    it('togglePin calls API and updates local clip', async () => {
        const original = mockClip({ id: 'pin-1', pinned: false });
        useClipStore.getState().addClip(original);
        const updated = { ...original, pinned: true };
        vi.mocked(invoke).mockResolvedValue(updated);
        await useClipStore.getState().togglePin('pin-1');
        expect(useClipStore.getState().clips[0].pinned).toBe(true);
    });

    it('toggleFavorite calls API and updates local clip', async () => {
        const original = mockClip({ id: 'fav-1', favorited: false });
        useClipStore.getState().addClip(original);
        const updated = { ...original, favorited: true };
        vi.mocked(invoke).mockResolvedValue(updated);
        await useClipStore.getState().toggleFavorite('fav-1');
        expect(useClipStore.getState().clips[0].favorited).toBe(true);
    });

    it('updateTags calls API and updates local clip', async () => {
        const original = mockClip({ id: 'tag-1', tags: [] });
        useClipStore.getState().addClip(original);
        const updated = { ...original, tags: ['important', 'code'] };
        vi.mocked(invoke).mockResolvedValue(updated);
        await useClipStore.getState().updateTags('tag-1', ['important', 'code']);
        expect(useClipStore.getState().clips[0].tags).toEqual(['important', 'code']);
    });

    it('clearHistory empties all clips', async () => {
        vi.mocked(invoke).mockResolvedValue(undefined);
        useClipStore.getState().addClip(mockClip({ id: 'a' }));
        useClipStore.getState().addClip(mockClip({ id: 'b' }));
        await useClipStore.getState().clearHistory();
        expect(useClipStore.getState().clips).toHaveLength(0);
    });

    it('fetchClips sets loading state correctly', async () => {
        vi.mocked(invoke).mockResolvedValue([mockClip()]);
        const promise = useClipStore.getState().fetchClips();
        expect(useClipStore.getState().loading).toBe(true);
        await promise;
        expect(useClipStore.getState().loading).toBe(false);
    });

    it('setContentTypeFilter sets filter and triggers fetch', async () => {
        vi.mocked(invoke).mockResolvedValue([]);
        useClipStore.getState().setContentTypeFilter('image');
        expect(useClipStore.getState().contentTypeFilter).toBe('image');
    });

    it('deleteSelected removes multiple clips', async () => {
        vi.mocked(invoke).mockResolvedValue(undefined);
        useClipStore.getState().addClip(mockClip({ id: 'x' }));
        useClipStore.getState().addClip(mockClip({ id: 'y' }));
        useClipStore.getState().addClip(mockClip({ id: 'z' }));
        useClipStore.getState().toggleSelected('x');
        useClipStore.getState().toggleSelected('z');
        await useClipStore.getState().deleteSelected();
        expect(useClipStore.getState().clips).toHaveLength(1);
        expect(useClipStore.getState().clips[0].id).toBe('y');
        expect(useClipStore.getState().selectedIds.size).toBe(0);
    });

    it('handles API errors gracefully (no crash)', async () => {
        vi.mocked(invoke).mockRejectedValue(new Error('Network error'));
        useClipStore.getState().addClip(mockClip({ id: 'err-1' }));
        // Should not throw
        await useClipStore.getState().deleteClip('err-1');
        // Clip remains since API failed
        expect(useClipStore.getState().clips).toHaveLength(1);
    });
});

// =============================================================
// STRESS TESTS — large datasets
// =============================================================
describe('clipStore — Stress Tests', () => {
    let useClipStore: Awaited<ReturnType<typeof getClipStore>>;

    beforeEach(async () => {
        vi.resetModules();
        vi.mocked(invoke).mockReset();
        useClipStore = await getClipStore();
        useClipStore.setState({ clips: [], selectedIds: new Set() });
    });

    it('handles 500 clips: add + read', () => {
        const t0 = performance.now();
        const clips = generateClips(500);
        for (const clip of clips) {
            useClipStore.getState().addClip(clip);
        }
        const t1 = performance.now();
        const ms = t1 - t0;

        expect(useClipStore.getState().clips).toHaveLength(500);
        expect(ms).toBeLessThan(2000); // Should take < 2s
        console.log(`  ⏱ 500 clips added in ${ms.toFixed(0)}ms`);
    });

    it('handles 1000 clips: add + read', () => {
        const t0 = performance.now();
        const clips = generateClips(1000);
        for (const clip of clips) {
            useClipStore.getState().addClip(clip);
        }
        const t1 = performance.now();
        const ms = t1 - t0;

        expect(useClipStore.getState().clips).toHaveLength(1000);
        expect(ms).toBeLessThan(5000); // Should take < 5s
        console.log(`  ⏱ 1000 clips added in ${ms.toFixed(0)}ms`);
    });

    it('handles 5000 clips: add + read', () => {
        const t0 = performance.now();
        const clips = generateClips(5000);
        for (const clip of clips) {
            useClipStore.getState().addClip(clip);
        }
        const t1 = performance.now();
        const ms = t1 - t0;

        expect(useClipStore.getState().clips).toHaveLength(5000);
        expect(ms).toBeLessThan(30000); // Should take < 30s
        console.log(`  ⏱ 5000 clips added in ${ms.toFixed(0)}ms`);
    });

    it('deleting from 1000 clips is fast', async () => {
        vi.mocked(invoke).mockResolvedValue(undefined);
        const clips = generateClips(1000);
        useClipStore.setState({ clips });

        const t0 = performance.now();
        // Delete every 10th clip
        for (let i = 0; i < 1000; i += 10) {
            await useClipStore.getState().deleteClip(`clip-${i}`);
        }
        const t1 = performance.now();
        const ms = t1 - t0;

        expect(useClipStore.getState().clips).toHaveLength(900);
        expect(ms).toBeLessThan(5000);
        console.log(`  ⏱ 100 deletions from 1000 clips in ${ms.toFixed(0)}ms`);
    });

    it('bulk selection + delete from 1000 clips', async () => {
        vi.mocked(invoke).mockResolvedValue(undefined);
        const clips = generateClips(1000);
        useClipStore.setState({ clips });

        const t0 = performance.now();
        // Select first 500
        for (let i = 0; i < 500; i++) {
            useClipStore.getState().toggleSelected(`clip-${i}`);
        }
        await useClipStore.getState().deleteSelected();
        const t1 = performance.now();
        const ms = t1 - t0;

        expect(useClipStore.getState().clips).toHaveLength(500);
        expect(useClipStore.getState().selectedIds.size).toBe(0);
        expect(ms).toBeLessThan(10000);
        console.log(`  ⏱ 500 bulk-delete from 1000 clips in ${ms.toFixed(0)}ms`);
    });

    it('addClip with deduplication across 1000 existing clips', () => {
        const clips = generateClips(1000);
        useClipStore.setState({ clips });

        const t0 = performance.now();
        // Re-add 200 clips (should dedup)
        for (let i = 0; i < 200; i++) {
            useClipStore.getState().addClip(
                mockClip({ id: `clip-${i}`, content: `Updated content #${i}` })
            );
        }
        const t1 = performance.now();
        const ms = t1 - t0;

        expect(useClipStore.getState().clips).toHaveLength(1000); // No growth
        // First 200 clips should have updated content
        const firstClip = useClipStore.getState().clips[0];
        expect(firstClip.content).toContain('Updated content');
        expect(ms).toBeLessThan(3000);
        console.log(`  ⏱ 200 dedup-adds into 1000 clips in ${ms.toFixed(0)}ms`);
    });

    it('10000 clips: memory doesn\'t explode', () => {
        const t0 = performance.now();
        const clips = generateClips(10000);
        useClipStore.setState({ clips });
        const t1 = performance.now();

        expect(useClipStore.getState().clips).toHaveLength(10000);
        console.log(`  ⏱ 10000 clips setState in ${(t1 - t0).toFixed(0)}ms`);

        // Verify access is still fast
        const t2 = performance.now();
        const lastClip = useClipStore.getState().clips[9999];
        expect(lastClip.id).toBe('clip-9999');
        const t3 = performance.now();
        console.log(`  ⏱ Access clip[9999] in ${(t3 - t2).toFixed(2)}ms`);
    });
});

// =============================================================
// Edge Cases
// =============================================================
describe('clipStore — Edge Cases', () => {
    let useClipStore: Awaited<ReturnType<typeof getClipStore>>;

    beforeEach(async () => {
        vi.resetModules();
        vi.mocked(invoke).mockReset();
        useClipStore = await getClipStore();
        useClipStore.setState({ clips: [], selectedIds: new Set() });
    });

    it('handles clips with very long content (100KB)', () => {
        const longContent = 'x'.repeat(100_000);
        const clip = mockClip({ content: longContent });
        useClipStore.getState().addClip(clip);
        expect(useClipStore.getState().clips[0].content).toHaveLength(100_000);
    });

    it('handles clips with Unicode content', () => {
        const unicodeContent = '你好世界 🌍 مرحبا العالم 🎉 Привет мир 🚀 日本語テスト';
        const clip = mockClip({ content: unicodeContent });
        useClipStore.getState().addClip(clip);
        expect(useClipStore.getState().clips[0].content).toBe(unicodeContent);
    });

    it('handles clips with emoji-heavy content', () => {
        const emojis = '😀😃😄😁😆😅🤣😂🙂🙃😉😊😇🥰😍🤩😘😗☺😚😙🥲😋😛😜🤪😝🤑🤗🤭🤫🤔';
        const clip = mockClip({ content: emojis.repeat(100) });
        useClipStore.getState().addClip(clip);
        expect(useClipStore.getState().clips[0].content.length).toBeGreaterThan(0);
    });

    it('handles clips with special characters (HTML, SQL, etc.)', () => {
        const dangerous = `<script>alert('xss')</script> OR 1=1; DROP TABLE clips; --`;
        const clip = mockClip({ content: dangerous });
        useClipStore.getState().addClip(clip);
        expect(useClipStore.getState().clips[0].content).toBe(dangerous);
    });

    it('handles empty content clip', () => {
        const clip = mockClip({ content: '' });
        useClipStore.getState().addClip(clip);
        expect(useClipStore.getState().clips[0].content).toBe('');
    });

    it('handles null/undefined source fields', () => {
        const clip = mockClip({
            source_app: null,
            source_url: null,
            source_title: null,
            ai_category: null,
            ai_summary: null,
        });
        useClipStore.getState().addClip(clip);
        expect(useClipStore.getState().clips[0].source_app).toBeNull();
    });

    it('handles all content types', () => {
        const types = ['text', 'image', 'link', 'code', 'file'] as const;
        for (const ct of types) {
            useClipStore.getState().addClip(mockClip({ id: ct, content_type: ct }));
        }
        expect(useClipStore.getState().clips).toHaveLength(5);
        const contentTypes = useClipStore.getState().clips.map(c => c.content_type);
        expect(contentTypes).toContain('text');
        expect(contentTypes).toContain('image');
        expect(contentTypes).toContain('link');
        expect(contentTypes).toContain('code');
        expect(contentTypes).toContain('file');
    });

    it('handles clips with many tags', () => {
        const tags = Array.from({ length: 50 }, (_, i) => `tag-${i}`);
        const clip = mockClip({ tags });
        useClipStore.getState().addClip(clip);
        expect(useClipStore.getState().clips[0].tags).toHaveLength(50);
    });

    it('handles rapid addClip calls (simulating fast copying)', () => {
        const t0 = performance.now();
        for (let i = 0; i < 100; i++) {
            useClipStore.getState().addClip(mockClip({ id: `rapid-${i}` }));
        }
        const ms = performance.now() - t0;
        expect(useClipStore.getState().clips).toHaveLength(100);
        expect(ms).toBeLessThan(500); // should be very fast
        console.log(`  ⏱ 100 rapid adds in ${ms.toFixed(0)}ms`);
    });

    it('deleteClip on non-existent ID doesn\'t crash', async () => {
        vi.mocked(invoke).mockRejectedValue(new Error('Not found'));
        useClipStore.getState().addClip(mockClip({ id: 'exists' }));
        await useClipStore.getState().deleteClip('does-not-exist');
        // Original clip should still be there
        expect(useClipStore.getState().clips).toHaveLength(1);
    });

    it('togglePin on non-existent ID doesn\'t corrupt state', async () => {
        vi.mocked(invoke).mockRejectedValue(new Error('Not found'));
        useClipStore.getState().addClip(mockClip({ id: 'exists' }));
        await useClipStore.getState().togglePin('ghost');
        expect(useClipStore.getState().clips).toHaveLength(1);
    });
});
