import { useState, useRef, useEffect, useMemo } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import Fuse from 'fuse.js';
import { useI18n } from '../../i18n';

export interface QuickClip {
    id: string;
    content: string;
    content_type: string;
    source_app: string | null;
    source_url: string | null;
    source_title: string | null;
    ai_category: string | null;
    created_at: number;
    pinned: boolean;
    favorited: boolean;
}

type Tab = 'recent' | 'pinned';

export function useQuickPasteClips() {
    const { t: _t } = useI18n();
    const [clips, setClips] = useState<QuickClip[]>([]);
    const [search, setSearch] = useState('');
    const [selectedIndex, setSelectedIndex] = useState(0);
    const [loading, setLoading] = useState(true);
    const [tab, setTab] = useState<Tab>('recent');
    const searchRef = useRef<HTMLInputElement>(null);
    const listRef = useRef<HTMLDivElement>(null);
    const [thumbCache, setThumbCache] = useState<Record<string, string>>({});

    function syncTheme() {
        const themeId = localStorage.getItem('clipnova-theme') ?? 'deep-space';
        document.documentElement.setAttribute('data-theme', themeId);
    }

    useEffect(() => {
        syncTheme();
        const onStorage = (e: StorageEvent) => { if (e.key === 'clipnova-theme') syncTheme(); };
        window.addEventListener('storage', onStorage);
        return () => window.removeEventListener('storage', onStorage);
    }, []);

    function focusSearch() {
        const tryFocus = (attempts: number) => {
            if (attempts <= 0) return;
            searchRef.current?.focus();
            if (document.activeElement !== searchRef.current) setTimeout(() => tryFocus(attempts - 1), 30);
        };
        tryFocus(5);
        setTimeout(() => tryFocus(3), 100);
    }

    async function loadClips() {
        try {
            const data = await invoke<QuickClip[]>('get_clips_predictive', { activeApp: null });
            setClips(data);
        } catch (e) { console.error('Failed to load clips:', e); }
        finally { setLoading(false); }
    }

    useEffect(() => {
        loadClips();
        focusSearch();
        const unlistenOpen = listen('quickpaste:open', () => {
            syncTheme();
            setSearch('');
            setSelectedIndex(0);
            setTab('recent');
            loadClips();
            focusSearch();
        });
        const unlistenNew = listen('clip:new', () => { loadClips(); });
        const unlistenUrl = listen('clip:url-attached', () => { loadClips(); });
        const unlistenDel = listen('clip:deleted', () => { loadClips(); });
        return () => {
            unlistenOpen.then(fn => fn());
            unlistenNew.then(fn => fn());
            unlistenUrl.then(fn => fn());
            unlistenDel.then(fn => fn());
        };
    }, []);

    // Load thumbnails for image clips
    useEffect(() => {
        clips.forEach(clip => {
            if (clip.content_type === 'image' && clip.content.startsWith('file://') && !thumbCache[clip.id]) {
                const fileId = clip.content.replace('file://', '');
                invoke<string>('get_image_thumbnail', { id: fileId })
                    .then(b64 => setThumbCache(prev => ({ ...prev, [clip.id]: b64 })))
                    .catch(() => {});
            } else if (clip.content_type === 'image' && !clip.content.startsWith('file://') && !thumbCache[clip.id]) {
                const src = clip.content.startsWith('data:') ? clip.content : `data:image/png;base64,${clip.content}`;
                setThumbCache(prev => ({ ...prev, [clip.id]: src }));
            }
        });
    }, [clips]);

    const tabFiltered = useMemo(() =>
        tab === 'pinned' ? clips.filter(c => c.pinned || c.favorited) : clips,
        [clips, tab]
    );

    const fuse = useMemo(() => new Fuse(tabFiltered, {
        keys: ['content', 'source_app', 'ai_category', 'source_title'],
        threshold: 0.35,
        ignoreLocation: true,
        minMatchCharLength: 1,
    }), [tabFiltered]);

    const filtered = useMemo(() => {
        if (!search.trim()) return tabFiltered;
        return fuse.search(search).map(r => r.item);
    }, [search, tabFiltered, fuse]);

    useEffect(() => { setSelectedIndex(0); }, [search, tab]);

    async function pasteClip(clip: QuickClip) {
        try { await invoke('paste_and_close', { content: clip.content, contentType: clip.content_type }); }
        catch (e) { console.error('Paste failed:', e); }
    }

    return {
        clips, search, setSearch, selectedIndex, setSelectedIndex,
        loading, tab, setTab, searchRef, listRef, thumbCache,
        filtered, tabFiltered, pasteClip, loadClips, focusSearch,
    };
}
