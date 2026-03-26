// FileGrid.tsx — Center panel: file grid with icons, names, sizes
// Includes right-click context menu, clip count badges, virtual scroll, and drag-and-drop

import { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import { FileIcon, getFileCategory, formatFileSize } from './fileIcons';
import { IconFolder } from '../common/BrutalIcons';
import { ContextMenu } from '../common/ContextMenu';
import type { ContextMenuEntry } from '../common/ContextMenu';

interface DirEntry {
    name: string;
    path: string;
    is_dir: boolean;
    is_symlink: boolean;
    size: number;
    modified: number;
    extension: string;
}

interface FileGridProps {
    entries: DirEntry[];
    selectedPath: string | null;
    loading: boolean;
    error: string | null;
    onSelect: (entry: DirEntry) => void;
    onOpen: (entry: DirEntry) => void;
    onPreview: (entry: DirEntry) => void;
    onShowClips?: (filePath: string) => void;
    onDeleteDone?: () => void;
}

// Virtual scroll constants
const ITEM_HEIGHT = 90;      // approximate height of each grid row
const ITEM_MIN_WIDTH = 114;  // minmax(110px, 1fr) + 4px gap
const OVERSCAN = 3;          // extra rows to render above/below viewport

export function FileGrid({ entries, selectedPath, loading, error, onSelect, onOpen, onPreview, onShowClips, onDeleteDone }: FileGridProps) {
    const { t } = useTranslation();
    const containerRef = useRef<HTMLDivElement>(null);

    // Context menu state
    const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; entry: DirEntry } | null>(null);

    // Clip count badges
    const [clipCounts, setClipCounts] = useState<Record<string, number>>({});
    const fetchedPathsRef = useRef<string>('');

    // Virtual scroll state
    const [scrollTop, setScrollTop] = useState(0);
    const [containerHeight, setContainerHeight] = useState(600);
    const [columnsPerRow, setColumnsPerRow] = useState(6);

    // Measure container and compute columns
    useEffect(() => {
        const el = containerRef.current;
        if (!el) return;

        const measure = () => {
            const w = el.clientWidth;
            const h = el.clientHeight;
            setContainerHeight(h || 600);
            setColumnsPerRow(Math.max(1, Math.floor(w / ITEM_MIN_WIDTH)));
        };

        measure();
        const ro = new ResizeObserver(measure);
        ro.observe(el);
        return () => ro.disconnect();
    }, [entries.length]); // re-measure when entries change (grid may appear/disappear)

    const handleScroll = useCallback(() => {
        const el = containerRef.current;
        if (el) setScrollTop(el.scrollTop);
    }, []);

    // Compute visible window
    const { visibleEntries, topPad, bottomPad } = useMemo(() => {
        const cols = columnsPerRow;
        const total = Math.ceil(entries.length / cols);
        const startRow = Math.max(0, Math.floor(scrollTop / ITEM_HEIGHT) - OVERSCAN);
        const visibleRows = Math.ceil(containerHeight / ITEM_HEIGHT) + OVERSCAN * 2;
        const endRow = Math.min(total, startRow + visibleRows);

        const startIdx = startRow * cols;
        const endIdx = Math.min(entries.length, endRow * cols);

        return {
            visibleEntries: entries.slice(startIdx, endIdx),
            topPad: startRow * ITEM_HEIGHT,
            bottomPad: Math.max(0, (total - endRow) * ITEM_HEIGHT),
            totalRows: total,
        };
    }, [entries, scrollTop, containerHeight, columnsPerRow]);

    // Only use virtual scroll for large folders (>200 items)
    const useVirtual = entries.length > 200;

    // Fetch clip counts for visible entries (batch)
    useEffect(() => {
        const targetEntries = useVirtual ? visibleEntries : entries;
        const filePaths = targetEntries.filter((e) => !e.is_dir).map((e) => e.path);
        if (filePaths.length === 0) {
            setClipCounts({});
            return;
        }

        const key = filePaths.slice(0, 5).join('|');
        if (key === fetchedPathsRef.current) return;
        fetchedPathsRef.current = key;

        invoke<Record<string, number>>('get_batch_clip_counts', { paths: filePaths })
            .then(setClipCounts)
            .catch(() => setClipCounts({}));
    }, [entries, visibleEntries, useVirtual]);

    const handleContextMenu = useCallback((e: React.MouseEvent, entry: DirEntry) => {
        e.preventDefault();
        e.stopPropagation();
        onSelect(entry);
        setCtxMenu({ x: e.clientX, y: e.clientY, entry });
    }, [onSelect]);

    const closeCtxMenu = useCallback(() => {
        setCtxMenu(null);
    }, []);

    const handleCtxAction = useCallback(async (id: string) => {
        if (!ctxMenu) return;
        const { entry } = ctxMenu;

        switch (id) {
            case 'open':
                onOpen(entry);
                break;
            case 'open_with':
                try { await invoke('open_file_with', { path: entry.path }); } catch (e) { console.error('open_file_with:', e); }
                break;
            case 'copy_path':
                navigator.clipboard.writeText(entry.path).catch(() => { });
                break;
            case 'copy_name':
                navigator.clipboard.writeText(entry.name).catch(() => { });
                break;
            case 'copy_file':
                try { await invoke('re_copy_files', { paths: [entry.path] }); } catch (e) { console.error('copy_file:', e); }
                break;
            case 'reveal':
                try { await invoke('reveal_in_explorer', { filePath: entry.path }); } catch (e) { console.error('reveal:', e); }
                break;
            case 'preview':
                onPreview(entry);
                break;
            case 'show_clips':
                onShowClips?.(entry.path);
                break;
            case 'delete':
                try {
                    await invoke('delete_to_trash', { path: entry.path });
                    onDeleteDone?.();
                } catch (e) {
                    console.error('delete_to_trash:', e);
                }
                break;
        }

        setCtxMenu(null);
    }, [ctxMenu, onOpen, onPreview, onShowClips, onDeleteDone]);

    const buildCtxItems = useCallback((entry: DirEntry): ContextMenuEntry[] => {
        const items: ContextMenuEntry[] = [
            { id: 'open', label: t('filebrowser.open', 'Open') },
        ];

        if (!entry.is_dir) {
            items.push({ id: 'open_with', label: t('filebrowser.open_with', 'Open With...') });
            items.push({ id: 'preview', label: t('filebrowser.preview', 'Preview') });
        }

        items.push({ type: 'separator' });
        items.push({ id: 'copy_path', label: t('filebrowser.copy_path', 'Copy Path') });
        items.push({ id: 'copy_name', label: t('filebrowser.copy_name', 'Copy Name') });
        items.push({ id: 'copy_file', label: t('filebrowser.copy_file', 'Copy File') });

        if (!entry.is_dir && clipCounts[entry.path]) {
            items.push({ type: 'separator' });
            items.push({
                id: 'show_clips',
                label: t('filebrowser.show_clips', 'Show Clips ({{count}})', { count: clipCounts[entry.path] }),
            });
        }

        items.push({ type: 'separator' });
        items.push({ id: 'reveal', label: t('filebrowser.reveal', 'Reveal') });
        items.push({ id: 'delete', label: t('filebrowser.delete', 'Delete') });

        return items;
    }, [t, clipCounts]);

    // Drag-and-drop: set file path as drag data
    const handleDragStart = useCallback((e: React.DragEvent, entry: DirEntry) => {
        e.dataTransfer.effectAllowed = 'copyMove';
        e.dataTransfer.setData('text/plain', entry.path);
        e.dataTransfer.setData('text/uri-list', `file:///${entry.path.replace(/\\/g, '/')}`);
        e.dataTransfer.setData('application/x-clipnova-file', JSON.stringify({
            path: entry.path,
            name: entry.name,
            is_dir: entry.is_dir,
        }));
    }, []);

    if (loading) {
        return (
            <div className="cn-fb-grid cn-fb-grid--empty">
                <span className="cn-fb-grid__loading">{t('filebrowser.loading', 'Loading...')}</span>
            </div>
        );
    }

    if (error) {
        return (
            <div className="cn-fb-grid cn-fb-grid--empty">
                <span className="cn-fb-grid__error">{error}</span>
            </div>
        );
    }

    if (entries.length === 0) {
        return (
            <div className="cn-fb-grid cn-fb-grid--empty">
                <IconFolder size={32} />
                <span>{t('filebrowser.empty', 'Empty folder')}</span>
            </div>
        );
    }

    const renderEntries = useVirtual ? visibleEntries : entries;

    return (
        <>
            <div
                ref={containerRef}
                className="cn-fb-grid"
                onScroll={useVirtual ? handleScroll : undefined}
                style={useVirtual ? { overflow: 'auto' } : undefined}
            >
                {/* Virtual scroll spacer top */}
                {useVirtual && topPad > 0 && (
                    <div style={{ height: topPad, gridColumn: '1 / -1' }} />
                )}

                {renderEntries.map((entry) => {
                    const category = getFileCategory(entry.extension, entry.is_dir);
                    const isSelected = selectedPath === entry.path;
                    const clipCount = clipCounts[entry.path] || 0;

                    return (
                        <button
                            key={entry.path}
                            data-file-path={entry.path}
                            className={`cn-fb-grid__item${isSelected ? ' cn-fb-grid__item--selected' : ''}${entry.is_dir ? ' cn-fb-grid__item--dir' : ''}`}
                            onClick={() => onSelect(entry)}
                            onDoubleClick={() => onOpen(entry)}
                            onContextMenu={(e) => handleContextMenu(e, entry)}
                            draggable
                            onDragStart={(e) => handleDragStart(e, entry)}
                            title={entry.name}
                        >
                            <div className="cn-fb-grid__icon">
                                <FileIcon category={category} size={28} />
                                {entry.is_symlink && <span className="cn-fb-grid__symlink">↗</span>}
                                {clipCount > 0 && (
                                    <span className="cn-fb-grid__badge">{clipCount}</span>
                                )}
                            </div>
                            <div className="cn-fb-grid__name">{entry.name}</div>
                            <div className="cn-fb-grid__meta">
                                {entry.is_dir
                                    ? t('filebrowser.folder', 'Folder')
                                    : formatFileSize(entry.size)}
                            </div>
                        </button>
                    );
                })}

                {/* Virtual scroll spacer bottom */}
                {useVirtual && bottomPad > 0 && (
                    <div style={{ height: bottomPad, gridColumn: '1 / -1' }} />
                )}
            </div>

            {ctxMenu && (
                <ContextMenu
                    x={ctxMenu.x}
                    y={ctxMenu.y}
                    items={buildCtxItems(ctxMenu.entry)}
                    onSelect={handleCtxAction}
                    onClose={closeCtxMenu}
                />
            )}
        </>
    );
}
