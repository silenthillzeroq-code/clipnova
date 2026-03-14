import { useState, useRef } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { useI18n } from '../../i18n';
import type { ToolDef, View } from './QuickPasteTypes';

const TOOLS: ToolDef[] = [
    { id: 'uuid', i18nKey: 'qp.tools.uuid', needsInput: false },
    { id: 'password', i18nKey: 'qp.tools.password', needsInput: true, inputPlaceholder: '16' },
    { id: 'calc', i18nKey: 'qp.tools.calc', needsInput: true, inputPlaceholder: '2*(3+4)^2' },
    { id: 'date', i18nKey: 'qp.tools.date', needsInput: false },
    { id: 'lorem', i18nKey: 'qp.tools.lorem', needsInput: true, inputPlaceholder: '1-10' },
    { id: 'color', i18nKey: 'qp.tools.color', needsInput: true, inputPlaceholder: '#ff5733' },
    { id: 'base64', i18nKey: 'qp.tools.base64', needsInput: true, inputPlaceholder: 'text' },
    { id: 'hash', i18nKey: 'qp.tools.hash', needsInput: true, inputPlaceholder: 'text' },
    { id: 'timestamp', i18nKey: 'qp.tools.timestamp', needsInput: true, inputPlaceholder: 'unix' },
    { id: 'counter', i18nKey: 'qp.tools.counter', needsInput: true },
    { id: 'case', i18nKey: 'qp.tools.case', needsInput: true, inputPlaceholder: 'Hello World' },
    { id: 'url_encode', i18nKey: 'qp.tools.urlEnc', needsInput: true, inputPlaceholder: 'text' },
    { id: 'eyedropper', i18nKey: 'qp.tools.eyedropper', needsInput: false },
    { id: 'notes', i18nKey: 'qp.tools.notes', needsInput: false },
    { id: 'units', i18nKey: 'qp.tools.units', needsInput: true, inputPlaceholder: '5km' },
    { id: 'date_calc', i18nKey: 'qp.tools.dateCalc', needsInput: true, inputPlaceholder: '+30  25.12.2025' },
    { id: 'translit', i18nKey: 'qp.tools.translit', needsInput: true, inputPlaceholder: 'Привет мир' },
    { id: 'json_fmt', i18nKey: 'qp.tools.jsonFmt', needsInput: true, inputPlaceholder: '{"key":"value"}' },
    { id: 'regex_test', i18nKey: 'qp.tools.regexTest', needsInput: true, inputPlaceholder: '/hello/ hello world' },
];

export function useQuickPasteTools() {
    const { t: _t } = useI18n();
    const [view, setView] = useState<View>('clips');
    const [activeTool, setActiveTool] = useState<ToolDef | null>(null);
    const [toolInput, setToolInput] = useState('');
    const [toolResult, setToolResult] = useState('');
    const toolInputRef = useRef<HTMLInputElement>(null);
    const [toolbarExpanded, setToolbarExpanded] = useState(false);

    const [pinnedToolIds, setPinnedToolIds] = useState<string[]>(() => {
        try { return JSON.parse(localStorage.getItem('clipnova-pinned-tools') || '[]'); } catch { return []; }
    });

    const togglePinTool = (id: string) => {
        setPinnedToolIds(prev => {
            const next = prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id];
            localStorage.setItem('clipnova-pinned-tools', JSON.stringify(next));
            return next;
        });
    };

    const sortedTools = [...TOOLS].sort((a, b) => {
        const aPin = pinnedToolIds.includes(a.id) ? 0 : 1;
        const bPin = pinnedToolIds.includes(b.id) ? 0 : 1;
        return aPin - bPin;
    });

    function handleToolClick(tool: ToolDef, openNotesFn?: () => void) {
        if (tool.id === 'notes') { if (openNotesFn) openNotesFn(); else setView('notes' as View); return; }
        if (tool.id === 'eyedropper') { pickColor(); return; }
        if (!tool.needsInput) { runTool(tool, ''); return; }
        setActiveTool(tool);
        setToolInput('');
        setToolResult('');
        setView('tool-input');
        setTimeout(() => toolInputRef.current?.focus(), 50);
    }

    async function runTool(tool: ToolDef, input: string) {
        setActiveTool(tool);
        try {
            const result = await invoke<string>('run_quick_tool', { toolId: tool.id, input: input || null });
            setToolResult(result);
            setView('tool-result');
        } catch (e: any) {
            setToolResult(`Error: ${e}`);
            setView('tool-result');
        }
    }

    async function pickColor() {
        try {
            const result = await invoke<string>('pick_screen_color');
            setToolResult(result);
            setActiveTool(TOOLS.find(x => x.id === 'eyedropper')!);
            setView('tool-result');
        } catch (e: any) {
            setToolResult(`Error: ${e}`);
            setView('tool-result');
        }
    }

    async function pasteToolResult() {
        if (!toolResult) return;
        try { await invoke('paste_and_close', { content: toolResult, contentType: 'text' }); }
        catch (e) { console.error('Paste failed:', e); }
    }

    function resetToolState() {
        setView('clips');
        setActiveTool(null);
        setToolInput('');
        setToolResult('');
        setToolbarExpanded(false);
    }

    return {
        view, setView, activeTool, toolInput, setToolInput, toolResult,
        toolInputRef, toolbarExpanded, setToolbarExpanded, pinnedToolIds,
        togglePinTool, sortedTools, handleToolClick, runTool, pasteToolResult,
        resetToolState, TOOLS,
    };
}
