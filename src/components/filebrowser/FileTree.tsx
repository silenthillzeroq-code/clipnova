// FileTree.tsx — Left panel: Quick Access + directory tree with lazy-load

import { useState, useEffect, useCallback } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { useTranslation } from 'react-i18next';
import { IconFolder, IconChevronRight, IconChevronDown } from '../common/BrutalIcons';

interface QuickAccessDir {
    name: string;
    path: string;
    exists: boolean;
}

interface TreeNode {
    name: string;
    path: string;
    is_dir: boolean;
    children: TreeNode[];
}

interface FileTreeProps {
    currentPath: string;
    onNavigate: (path: string) => void;
}

export function FileTree({ currentPath, onNavigate }: FileTreeProps) {
    const { t } = useTranslation();
    const [quickDirs, setQuickDirs] = useState<QuickAccessDir[]>([]);
    const [expandedPaths, setExpandedPaths] = useState<Set<string>>(new Set());
    const [treeCache, setTreeCache] = useState<Map<string, TreeNode[]>>(new Map());

    useEffect(() => {
        invoke<QuickAccessDir[]>('get_quick_access_dirs').then(setQuickDirs).catch(() => { });
    }, []);

    const toggleExpand = useCallback(async (path: string) => {
        const next = new Set(expandedPaths);
        if (next.has(path)) {
            next.delete(path);
        } else {
            next.add(path);
            // Load children if not cached
            if (!treeCache.has(path)) {
                try {
                    const children = await invoke<TreeNode[]>('get_directory_tree', { path, depth: 1 });
                    setTreeCache((prev) => {
                        const m = new Map(prev);
                        m.set(path, children);
                        return m;
                    });
                } catch {
                    // Access denied or other error — just mark as expanded with empty
                    setTreeCache((prev) => {
                        const m = new Map(prev);
                        m.set(path, []);
                        return m;
                    });
                }
            }
        }
        setExpandedPaths(next);
    }, [expandedPaths, treeCache]);

    const renderTreeNode = (node: TreeNode, depth: number) => {
        const isExpanded = expandedPaths.has(node.path);
        const isActive = currentPath.replace(/\//g, '\\').toLowerCase() === node.path.replace(/\//g, '\\').toLowerCase();
        const children = treeCache.get(node.path) || [];

        return (
            <div key={node.path} className="cn-fb-tree__node">
                <div
                    className={`cn-fb-tree__item${isActive ? ' cn-fb-tree__item--active' : ''}`}
                    style={{ paddingLeft: `${8 + depth * 14}px` }}
                >
                    <button
                        className="cn-fb-tree__expand"
                        onClick={() => toggleExpand(node.path)}
                    >
                        {isExpanded ? <IconChevronDown size={10} /> : <IconChevronRight size={10} />}
                    </button>
                    <button
                        className="cn-fb-tree__label"
                        onClick={() => onNavigate(node.path)}
                    >
                        <IconFolder size={13} />
                        <span>{node.name}</span>
                    </button>
                </div>
                {isExpanded && children.length > 0 && (
                    <div className="cn-fb-tree__children">
                        {children.map((child) => renderTreeNode(child, depth + 1))}
                    </div>
                )}
            </div>
        );
    };

    // Separate quick access vs drive entries
    const userDirs = quickDirs.filter((d) => !d.name.includes('Drive') && d.exists);
    const drives = quickDirs.filter((d) => d.name.includes('Drive') && d.exists);

    return (
        <div className="cn-fb-tree">
            {/* Quick Access */}
            <div className="cn-fb-tree__section">
                <div className="cn-fb-tree__heading">{t('filebrowser.quick_access', 'QUICK ACCESS')}</div>
                {userDirs.map((dir) => {
                    const isActive = currentPath.replace(/\//g, '\\').toLowerCase() === dir.path.replace(/\//g, '\\').toLowerCase();
                    return (
                        <button
                            key={dir.path}
                            className={`cn-fb-tree__quick${isActive ? ' cn-fb-tree__item--active' : ''}`}
                            onClick={() => onNavigate(dir.path)}
                        >
                            <IconFolder size={13} />
                            <span>{t(`filebrowser.dir_${dir.name.toLowerCase()}`, dir.name)}</span>
                        </button>
                    );
                })}
            </div>

            {/* Drives */}
            <div className="cn-fb-tree__section">
                <div className="cn-fb-tree__heading">{t('filebrowser.drives', 'DRIVES')}</div>
                {drives.map((drv) => {
                    const driveNode: TreeNode = { name: drv.name, path: drv.path, is_dir: true, children: [] };
                    return renderTreeNode(driveNode, 0);
                })}
            </div>
        </div>
    );
}
