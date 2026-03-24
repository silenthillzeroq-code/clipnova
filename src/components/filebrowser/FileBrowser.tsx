// FileBrowser.tsx — Main File Manager layout
// Layout: FileTree (left) | FileBreadcrumbs + SortBar + FileGrid (center) | FileInfoBar (bottom)

import { useState, useCallback, useEffect, useMemo } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { emit } from '@tauri-apps/api/event';
import { useTranslation } from 'react-i18next';
import { FileTree } from './FileTree';
import { FileGrid } from './FileGrid';
import { FileBreadcrumbs } from './FileBreadcrumbs';
import { FileInfoBar } from './FileInfoBar';
import { FilePreview } from './FilePreview';
import './FileBrowser.css';

interface DirEntry {
    name: string;
    path: string;
    is_dir: boolean;
    is_symlink: boolean;
    size: number;
    modified: number;
    extension: string;
}

interface FileInfo {
    name: string;
    path: string;
    size: number;
    modified: number;
    created: number;
    extension: string;
    is_dir: boolean;
    is_symlink: boolean;
    is_readonly: boolean;
}

type SortKey = 'name' | 'size' | 'date' | 'type';
type SortDir = 'asc' | 'desc';

interface FileBrowserProps {
    navigateToPath?: string | null;
    onNavigateHandled?: () => void;
}

export function FileBrowser({ navigateToPath, onNavigateHandled }: FileBrowserProps) {
    const { t } = useTranslation();

    // Get initial path from user home
    const getInitialPath = () => {
        const userProfile = 'C:\\Users';
        return userProfile;
    };

    const [currentPath, setCurrentPath] = useState<string>(getInitialPath());
    const [entries, setEntries] = useState<DirEntry[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [selectedEntry, setSelectedEntry] = useState<DirEntry | null>(null);
    const [fileInfo, setFileInfo] = useState<FileInfo | null>(null);

    // Preview
    const [previewEntry, setPreviewEntry] = useState<{ path: string; name: string } | null>(null);

    // Navigation history
    const [history, setHistory] = useState<string[]>([getInitialPath()]);
    const [historyIndex, setHistoryIndex] = useState(0);

    // Sorting
    const [sortKey, setSortKey] = useState<SortKey>('name');
    const [sortDir, setSortDir] = useState<SortDir>('asc');

    const handleSort = useCallback((key: SortKey) => {
        if (sortKey === key) {
            setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
        } else {
            setSortKey(key);
            setSortDir('asc');
        }
    }, [sortKey]);

    // Sort entries: directories first, then sort within each group
    const sortedEntries = useMemo(() => {
        const dirs = entries.filter((e) => e.is_dir);
        const files = entries.filter((e) => !e.is_dir);

        const comparator = (a: DirEntry, b: DirEntry): number => {
            let cmp = 0;
            switch (sortKey) {
                case 'name':
                    cmp = a.name.toLowerCase().localeCompare(b.name.toLowerCase());
                    break;
                case 'size':
                    cmp = a.size - b.size;
                    break;
                case 'date':
                    cmp = a.modified - b.modified;
                    break;
                case 'type':
                    cmp = a.extension.toLowerCase().localeCompare(b.extension.toLowerCase());
                    if (cmp === 0) cmp = a.name.toLowerCase().localeCompare(b.name.toLowerCase());
                    break;
            }
            return sortDir === 'asc' ? cmp : -cmp;
        };

        dirs.sort(comparator);
        files.sort(comparator);
        return [...dirs, ...files];
    }, [entries, sortKey, sortDir]);

    // Load directory contents
    const loadDirectory = useCallback(async (path: string) => {
        setLoading(true);
        setError(null);
        setSelectedEntry(null);
        setFileInfo(null);

        try {
            const result = await invoke<DirEntry[]>('list_directory', { path });
            setEntries(result);
        } catch (e: unknown) {
            const msg = typeof e === 'string' ? e : (e as Error)?.message || 'Failed to read directory';
            setError(msg);
            setEntries([]);
        } finally {
            setLoading(false);
        }
    }, []);

    // Navigate to a path (adds to history)
    const navigateTo = useCallback((path: string) => {
        setCurrentPath(path);
        setHistory((prev) => {
            const newHistory = prev.slice(0, historyIndex + 1);
            newHistory.push(path);
            return newHistory;
        });
        setHistoryIndex((prev) => prev + 1);
    }, [historyIndex]);

    // Preview file
    const handlePreview = useCallback((entry: { path: string; name: string; is_dir: boolean }) => {
        if (!entry.is_dir) {
            setPreviewEntry({ path: entry.path, name: entry.name });
        }
    }, []);

    // Initial load + load on path change
    useEffect(() => {
        // On first mount, try to start from user's home
        invoke<{ name: string; path: string; exists: boolean }[]>('get_quick_access_dirs')
            .then((dirs) => {
                const desktop = dirs.find((d) => d.name === 'Desktop' && d.exists);
                if (desktop && currentPath === getInitialPath()) {
                    const homePath = desktop.path.replace(/\\Desktop$/, '');
                    setCurrentPath(homePath);
                    setHistory([homePath]);
                    setHistoryIndex(0);
                }
            })
            .catch(() => { });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Handle external navigation (e.g. "Show in Files" from clip detail)
    useEffect(() => {
        if (!navigateToPath) return;

        // Determine if it's a file or directory
        const normalized = navigateToPath.replace(/\//g, '\\');
        const parts = normalized.split('\\');
        const parentDir = parts.slice(0, -1).join('\\');

        if (parentDir) {
            navigateTo(parentDir);
        }

        onNavigateHandled?.();
    }, [navigateToPath, onNavigateHandled, navigateTo]);

    useEffect(() => {
        loadDirectory(currentPath);
    }, [currentPath, loadDirectory]);

    // Select file → fetch detailed info
    const handleSelect = useCallback(async (entry: DirEntry) => {
        setSelectedEntry(entry);
        try {
            const info = await invoke<FileInfo>('get_file_info', { path: entry.path });
            setFileInfo(info);
        } catch {
            setFileInfo(null);
        }
    }, []);

    // Double-click → navigate into folder or open file
    const handleOpen = useCallback(async (entry: DirEntry) => {
        if (entry.is_dir) {
            navigateTo(entry.path);
        } else {
            // Route .html/.htm files to the WebViewer
            const ext = entry.extension?.toLowerCase();
            if (ext === 'html' || ext === 'htm') {
                const fileUrl = `file:///${entry.path.replace(/\\/g, '/')}`;
                void emit('app:open-target', `webviewer:${fileUrl}`);
                return;
            }
            try {
                await invoke('open_file_default', { path: entry.path });
            } catch (e) {
                console.error('Failed to open file:', e);
            }
        }
    }, [navigateTo]);

    // Navigation controls
    const canGoBack = historyIndex > 0;
    const canGoForward = historyIndex < history.length - 1;

    const goBack = useCallback(() => {
        if (!canGoBack) return;
        const newIndex = historyIndex - 1;
        setHistoryIndex(newIndex);
        setCurrentPath(history[newIndex]);
    }, [canGoBack, historyIndex, history]);

    const goForward = useCallback(() => {
        if (!canGoForward) return;
        const newIndex = historyIndex + 1;
        setHistoryIndex(newIndex);
        setCurrentPath(history[newIndex]);
    }, [canGoForward, historyIndex, history]);

    const goHome = useCallback(() => {
        const userProfile = history[0] || 'C:\\Users';
        navigateTo(userProfile);
    }, [history, navigateTo]);

    // Navigate from breadcrumbs or tree
    const handleNavigate = useCallback((path: string) => {
        navigateTo(path);
    }, [navigateTo]);

    const sortOptions: { key: SortKey; label: string }[] = [
        { key: 'name', label: t('filebrowser.sort_name', 'Name') },
        { key: 'size', label: t('filebrowser.sort_size', 'Size') },
        { key: 'date', label: t('filebrowser.sort_date', 'Date') },
        { key: 'type', label: t('filebrowser.sort_type', 'Type') },
    ];

    return (
        <div className="cn-fb">
            {/* Left — Tree */}
            <div className="cn-fb__tree">
                <FileTree currentPath={currentPath} onNavigate={handleNavigate} />
            </div>

            {/* Center — Breadcrumbs + Sort + Grid */}
            <div className="cn-fb__main">
                <FileBreadcrumbs
                    currentPath={currentPath}
                    canGoBack={canGoBack}
                    canGoForward={canGoForward}
                    onNavigate={handleNavigate}
                    onGoBack={goBack}
                    onGoForward={goForward}
                    onGoHome={goHome}
                />

                {/* Sort bar */}
                <div className="cn-fb-sort">
                    {sortOptions.map((opt) => (
                        <button
                            key={opt.key}
                            className={`cn-fb-sort__btn${sortKey === opt.key ? ' cn-fb-sort__btn--active' : ''}`}
                            onClick={() => handleSort(opt.key)}
                        >
                            {opt.label}
                            {sortKey === opt.key && (
                                <span className="cn-fb-sort__arrow">{sortDir === 'asc' ? '▲' : '▼'}</span>
                            )}
                        </button>
                    ))}
                </div>

                <FileGrid
                    entries={sortedEntries}
                    selectedPath={selectedEntry?.path || null}
                    loading={loading}
                    error={error}
                    onSelect={handleSelect}
                    onOpen={handleOpen}
                    onPreview={handlePreview}
                    onShowClips={(filePath) => {
                        // Navigate to clips section filtered by source file
                        invoke('search_clips_by_source_file', { term: filePath, limit: 100 }).catch(() => { });
                    }}
                    onDeleteDone={() => loadDirectory(currentPath)}
                />

                {/* Bottom — Info bar */}
                <FileInfoBar
                    fileInfo={fileInfo}
                    entryCount={entries.length}
                />
            </div>

            {/* Preview overlay */}
            {previewEntry && (
                <FilePreview
                    filePath={previewEntry.path}
                    fileName={previewEntry.name}
                    onClose={() => setPreviewEntry(null)}
                />
            )}
        </div>
    );
}
