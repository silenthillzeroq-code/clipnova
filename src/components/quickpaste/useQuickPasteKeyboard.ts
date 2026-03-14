import { useCallback, useEffect } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { QuickClip, TransformInfo, View } from './QuickPasteTypes';

interface UseQuickPasteKeyboardOptions {
    view: View;
    filtered: QuickClip[];
    selectedIndex: number;
    setSelectedIndex: (fn: (prev: number) => number) => void;
    transforms: TransformInfo[];
    transformIndex: number;
    setTransformIndex: (fn: (prev: number) => number) => void;
    activeClip: QuickClip | null;
    transforming: boolean;
    toolInput: string;
    toolResult: string;
    activeTool: any;
    editContent: string;
    diffClips: [QuickClip | null, QuickClip | null];
    tab: 'recent' | 'pinned';
    pasteClip: (clip: QuickClip) => void;
    openTransforms: (clip: QuickClip) => void;
    applyTransform: (tr: TransformInfo) => void;
    goBackToClips: () => void;
    openEdit: (clip: QuickClip) => void;
    openNotes: () => void;
    showDiff: () => void;
    runTool: (tool: any, input: string) => void;
    pasteToolResult: () => void;
    pasteEdited: () => void;
    searchRef: React.RefObject<HTMLInputElement | null>;
    setTab: (tab: 'recent' | 'pinned') => void;
    setToolbarExpanded: (v: boolean) => void;
}

export function useQuickPasteKeyboard(opts: UseQuickPasteKeyboardOptions) {
    const {
        view, filtered, selectedIndex, setSelectedIndex,
        transforms, transformIndex, setTransformIndex,
        activeClip, transforming, toolInput, toolResult, activeTool,
        editContent, diffClips, pasteClip, openTransforms, applyTransform,
        goBackToClips, openEdit, openNotes, showDiff, runTool,
        pasteToolResult, pasteEdited, searchRef, setTab, setToolbarExpanded,
    } = opts;

    const handleKeyDown = useCallback((e: KeyboardEvent) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            if (view === 'tools-grid') { goBackToClips(); setToolbarExpanded(false); }
            else if (view !== 'clips') { goBackToClips(); }
            else { invoke('close_quickpaste').catch(() => {}); }
            return;
        }
        if (e.ctrlKey && e.key === 'n') { e.preventDefault(); openNotes(); return; }
        if (e.ctrlKey && e.key === 'd' && diffClips[0] && diffClips[1]) { e.preventDefault(); showDiff(); return; }
        if (e.ctrlKey && e.key === '1') { e.preventDefault(); setTab('recent'); setSelectedIndex(() => 0); return; }
        if (e.ctrlKey && e.key === '2') { e.preventDefault(); setTab('pinned'); setSelectedIndex(() => 0); return; }

        if (view === 'clips') {
            if (e.key === 'ArrowDown') { e.preventDefault(); setSelectedIndex(p => Math.min(p + 1, filtered.length - 1)); return; }
            if (e.key === 'ArrowUp') { e.preventDefault(); setSelectedIndex(p => Math.max(p - 1, 0)); return; }
            if (e.key === 'Enter') { e.preventDefault(); if (filtered[selectedIndex]) pasteClip(filtered[selectedIndex]); return; }
            if ((e.key === 'ArrowRight' || e.key === 'Tab') && !e.shiftKey) { e.preventDefault(); if (filtered[selectedIndex]) openTransforms(filtered[selectedIndex]); return; }
            if (e.key === 'e' && !e.ctrlKey && document.activeElement !== searchRef.current) { e.preventDefault(); if (filtered[selectedIndex]) openEdit(filtered[selectedIndex]); return; }
        } else if (view === 'transforms') {
            if (e.key === 'ArrowDown') { e.preventDefault(); setTransformIndex(p => Math.min(p + 1, transforms.length - 1)); return; }
            if (e.key === 'ArrowUp') { e.preventDefault(); setTransformIndex(p => Math.max(p - 1, 0)); return; }
            if (e.key === 'Enter') { e.preventDefault(); if (transforms[transformIndex]) applyTransform(transforms[transformIndex]); return; }
            if (e.key === 'ArrowLeft') { e.preventDefault(); goBackToClips(); return; }
        } else if (view === 'tool-input') {
            if (e.key === 'Enter') { e.preventDefault(); if (activeTool) runTool(activeTool, toolInput); return; }
        } else if (view === 'tool-result') {
            if (e.key === 'Enter') { e.preventDefault(); pasteToolResult(); return; }
        } else if (view === 'edit') {
            if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); pasteEdited(); return; }
        }
    }, [filtered, selectedIndex, view, transforms, transformIndex, activeClip, transforming, toolInput, toolResult, activeTool, editContent, diffClips]);

    useEffect(() => {
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [handleKeyDown]);
}
