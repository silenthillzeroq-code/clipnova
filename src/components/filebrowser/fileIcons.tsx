// fileIcons.tsx — Extension → BrutalIcon mapping for File Manager

import React from 'react';
import {
    IconBraces, IconImage, IconCalendar, IconKey,
    IconSettings, IconHash, IconCode, IconFolder,
} from '../common/BrutalIcons';

// ── File-type icon props ─────────────────

interface FileIconProps {
    size?: number;
    className?: string;
}

// ── New file-type specific icons ─────────

function Svg({ size = 24, className, children }: { size?: number; className?: string; children: React.ReactNode }) {
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeLinecap="square"
            strokeLinejoin="miter"
            className={className}
        >
            {children}
        </svg>
    );
}

/** Document file icon */
export function IconFileDoc({ size, className }: FileIconProps) {
    return (
        <Svg size={size} className={className}>
            <path d="M4 2 L16 2 L20 6 L20 22 L4 22 Z" strokeWidth="2" />
            <path d="M16 2 L16 6 L20 6" strokeWidth="1.5" />
            <line x1="8" y1="10" x2="16" y2="10" strokeWidth="1.5" />
            <line x1="8" y1="13" x2="16" y2="13" strokeWidth="1.5" />
            <line x1="8" y1="16" x2="13" y2="16" strokeWidth="1.5" />
            <rect x="8" y="7" width="4" height="1.5" fill="var(--accent-1)" stroke="none" />
        </Svg>
    );
}

/** Code file icon */
export function IconFileCode({ size, className }: FileIconProps) {
    return (
        <Svg size={size} className={className}>
            <path d="M4 2 L16 2 L20 6 L20 22 L4 22 Z" strokeWidth="2" />
            <path d="M16 2 L16 6 L20 6" strokeWidth="1.5" />
            <path d="M9 11 L6 14 L9 17" strokeWidth="1.5" fill="none" />
            <path d="M15 11 L18 14 L15 17" strokeWidth="1.5" fill="none" />
            <line x1="13" y1="10" x2="11" y2="18" strokeWidth="1" stroke="var(--accent-1)" />
        </Svg>
    );
}

/** Image file icon */
export function IconFileImage({ size, className }: FileIconProps) {
    return (
        <Svg size={size} className={className}>
            <path d="M4 2 L16 2 L20 6 L20 22 L4 22 Z" strokeWidth="2" />
            <path d="M16 2 L16 6 L20 6" strokeWidth="1.5" />
            <path d="M4 17 L9 12 L12 15 L15 11 L20 17" strokeWidth="1.5" fill="currentColor" opacity="0.12" />
            <rect x="15" y="9" width="3" height="3" fill="var(--accent-1)" stroke="none" />
        </Svg>
    );
}

/** Video file icon */
export function IconFileVideo({ size, className }: FileIconProps) {
    return (
        <Svg size={size} className={className}>
            <path d="M4 2 L16 2 L20 6 L20 22 L4 22 Z" strokeWidth="2" />
            <path d="M16 2 L16 6 L20 6" strokeWidth="1.5" />
            <path d="M10 10 L10 18 L16 14 Z" strokeWidth="1.5" fill="var(--accent-1)" opacity="0.4" />
        </Svg>
    );
}

/** Audio file icon */
export function IconFileAudio({ size, className }: FileIconProps) {
    return (
        <Svg size={size} className={className}>
            <path d="M4 2 L16 2 L20 6 L20 22 L4 22 Z" strokeWidth="2" />
            <path d="M16 2 L16 6 L20 6" strokeWidth="1.5" />
            <line x1="10" y1="10" x2="10" y2="18" strokeWidth="2" />
            <line x1="14" y1="12" x2="14" y2="18" strokeWidth="2" />
            <rect x="8" y="16" width="4" height="3" fill="var(--accent-1)" stroke="none" />
        </Svg>
    );
}

/** Archive file icon */
export function IconFileArchive({ size, className }: FileIconProps) {
    return (
        <Svg size={size} className={className}>
            <path d="M4 2 L16 2 L20 6 L20 22 L4 22 Z" strokeWidth="2" />
            <path d="M16 2 L16 6 L20 6" strokeWidth="1.5" />
            <rect x="9" y="10" width="6" height="8" strokeWidth="1.5" />
            <line x1="9" y1="13" x2="15" y2="13" strokeWidth="1" />
            <rect x="10" y="14" width="4" height="2" fill="var(--accent-1)" stroke="none" />
        </Svg>
    );
}

/** Config file icon */
export function IconFileConfig({ size, className }: FileIconProps) {
    return (
        <Svg size={size} className={className}>
            <path d="M4 2 L16 2 L20 6 L20 22 L4 22 Z" strokeWidth="2" />
            <path d="M16 2 L16 6 L20 6" strokeWidth="1.5" />
            <rect x="9" y="11" width="6" height="6" strokeWidth="1.5" />
            <line x1="12" y1="9" x2="12" y2="11" strokeWidth="1" />
            <line x1="12" y1="17" x2="12" y2="19" strokeWidth="1" />
            <line x1="7" y1="14" x2="9" y2="14" strokeWidth="1" />
            <line x1="15" y1="14" x2="17" y2="14" strokeWidth="1" />
            <rect x="10.5" y="12.5" width="3" height="3" fill="var(--accent-1)" stroke="none" />
        </Svg>
    );
}

/** Exe/binary file icon */
export function IconFileExe({ size, className }: FileIconProps) {
    return (
        <Svg size={size} className={className}>
            <path d="M4 2 L16 2 L20 6 L20 22 L4 22 Z" strokeWidth="2" />
            <path d="M16 2 L16 6 L20 6" strokeWidth="1.5" />
            <path d="M8 12 L8 18 L16 18" strokeWidth="1.5" fill="none" />
            <rect x="8" y="11" width="2" height="2" fill="var(--accent-1)" stroke="none" />
        </Svg>
    );
}

/** Open folder icon */
export function IconFolderOpen({ size, className }: FileIconProps) {
    return (
        <Svg size={size} className={className}>
            <path d="M3 7 L3 20 L21 20 L21 10 L12 10 L10 7 Z" strokeWidth="2" fill="none" />
            <path d="M1 12 L5 8 L19 8 L21 10" strokeWidth="1.5" fill="none" />
            <rect x="5" y="13" width="4" height="2" fill="var(--accent-1)" opacity="0.3" stroke="none" />
        </Svg>
    );
}

// ── Extension → icon mapping ─────────────

const DOC_EXTS = new Set(['docx', 'doc', 'pdf', 'xlsx', 'xls', 'pptx', 'ppt', 'odt', 'rtf', 'txt', 'md', 'csv']);
const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'bmp', 'ico', 'tiff', 'tif']);
const VIDEO_EXTS = new Set(['mp4', 'avi', 'mkv', 'mov', 'webm', 'flv', 'wmv']);
const AUDIO_EXTS = new Set(['mp3', 'wav', 'flac', 'ogg', 'aac', 'wma', 'm4a']);
const ARCHIVE_EXTS = new Set(['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'zst']);
const CODE_EXTS = new Set(['rs', 'ts', 'tsx', 'js', 'jsx', 'py', 'go', 'java', 'cpp', 'c', 'h', 'hpp', 'css', 'html', 'htm', 'scss', 'less', 'vue', 'svelte', 'rb', 'php', 'swift', 'kt', 'scala', 'sh', 'bash', 'sql', 'lua', 'r', 'dart', 'zig', 'asm', 'wasm']);
const CONFIG_EXTS = new Set(['json', 'yaml', 'yml', 'toml', 'xml', 'env', 'ini', 'cfg', 'conf', 'properties', 'lock']);
const EXE_EXTS = new Set(['exe', 'msi', 'bat', 'ps1', 'cmd', 'com', 'dll', 'sys']);

export type FileCategory = 'doc' | 'image' | 'video' | 'audio' | 'archive' | 'code' | 'config' | 'exe' | 'folder' | 'other';

export function getFileCategory(ext: string, isDir: boolean): FileCategory {
    if (isDir) return 'folder';
    const e = ext.toLowerCase().replace(/^\./, '');
    if (DOC_EXTS.has(e)) return 'doc';
    if (IMAGE_EXTS.has(e)) return 'image';
    if (VIDEO_EXTS.has(e)) return 'video';
    if (AUDIO_EXTS.has(e)) return 'audio';
    if (ARCHIVE_EXTS.has(e)) return 'archive';
    if (CODE_EXTS.has(e)) return 'code';
    if (CONFIG_EXTS.has(e)) return 'config';
    if (EXE_EXTS.has(e)) return 'exe';
    return 'other';
}

/** Get the icon component for a file category */
export function FileIcon({ category, size = 20, className }: { category: FileCategory; size?: number; className?: string }) {
    switch (category) {
        case 'doc': return <IconFileDoc size={size} className={className} />;
        case 'image': return <IconFileImage size={size} className={className} />;
        case 'video': return <IconFileVideo size={size} className={className} />;
        case 'audio': return <IconFileAudio size={size} className={className} />;
        case 'archive': return <IconFileArchive size={size} className={className} />;
        case 'code': return <IconFileCode size={size} className={className} />;
        case 'config': return <IconFileConfig size={size} className={className} />;
        case 'exe': return <IconFileExe size={size} className={className} />;
        case 'folder': return <IconFolderOpen size={size} className={className} />;
        default: return <IconFileDoc size={size} className={className} />;
    }
}

/** Format file size to human-readable string */
export function formatFileSize(bytes: number): string {
    if (bytes === 0) return '—';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
