import React, { useState, useRef, useEffect } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { useI18n } from '../../i18n';
import { useQuickPasteClips, QuickClip } from './useQuickPasteClips';
import { useQuickPasteTools } from './useQuickPasteTools';
import { useQuickPasteKeyboard } from './useQuickPasteKeyboard';
import { icons } from './QuickPasteIcons';
import type { TransformInfo } from './QuickPasteTypes';
import '../QuickPaste.css';

export function QuickPaste() {
    const { t } = useI18n();

    // ── Clips hook ──
    const clipsHook = useQuickPasteClips();
    const {
        search, setSearch, selectedIndex, setSelectedIndex, loading,
        tab, setTab, searchRef, listRef, thumbCache, filtered,
    } = clipsHook;

    // ── Tools hook ──
    const toolsHook = useQuickPasteTools();
    const {
        view, setView, activeTool, toolInput, setToolInput, toolResult,
        toolInputRef, toolbarExpanded, setToolbarExpanded, pinnedToolIds,
        togglePinTool, sortedTools, handleToolClick, runTool, pasteToolResult,
        resetToolState,
    } = toolsHook;

    // ── Transforms state ──
    const [transforms, setTransforms] = useState<TransformInfo[]>([]);
    const [transformIndex, setTransformIndex] = useState(0);
    const [transforming, setTransforming] = useState(false);
    const [activeClip, setActiveClip] = useState<QuickClip | null>(null);
    const transformListRef = useRef<HTMLDivElement>(null);

    // ── Inline Edit state ──
    const [editContent, setEditContent] = useState('');
    const editRef = useRef<HTMLTextAreaElement>(null);

    // ── Quick Notes state ──
    const [notes, setNotes] = useState(() => localStorage.getItem('clipnova-quicknotes') ?? '');
    const notesRef = useRef<HTMLTextAreaElement>(null);

    // ── Clip Diff state ──
    const [diffClips, setDiffClips] = useState<[QuickClip | null, QuickClip | null]>([null, null]);

    // ── Reset on quickpaste:open ──
    useEffect(() => {
        const handler = () => {
            setTransforms([]);
            setTransforming(false);
            setActiveClip(null);
            resetToolState();
            setView('clips');
        };
        // Listen is handled in clipsHook, but we need to reset tool/transform state too
        import('@tauri-apps/api/event').then(({ listen }) => {
            const unlisten = listen('quickpaste:open', handler);
            return () => { unlisten.then(fn => fn()); };
        });
    }, []);

    // ── Actions ──

    async function pasteClip(clip: QuickClip) {
        try { await invoke('paste_and_close', { content: clip.content, contentType: clip.content_type }); }
        catch (e) { console.error('Paste failed:', e); }
    }

    async function openTransforms(clip: QuickClip) {
        setActiveClip(clip);
        setView('transforms');
        setTransformIndex(0);
        try {
            const trs = await invoke<TransformInfo[]>('get_transforms', { content: clip.content, contentType: clip.content_type });
            setTransforms(trs);
        } catch { setTransforms([]); }
    }

    async function applyTransform(tr: TransformInfo) {
        if (!activeClip || transforming) return;
        setTransforming(true);
        try {
            const result = await invoke<string>('apply_transform', { transformId: tr.id, content: activeClip.content, contentType: activeClip.content_type });
            await invoke('paste_and_close', { content: result, contentType: 'text' });
        } catch (e) { console.error('Transform failed:', e); }
        finally { setTransforming(false); }
    }

    function openEdit(clip: QuickClip) {
        setActiveClip(clip);
        if (clip.content_type !== 'image') {
            setEditContent(clip.content);
        }
        setView('edit');
        if (clip.content_type !== 'image') {
            setTimeout(() => editRef.current?.focus(), 50);
        }
    }

    async function pasteEdited() {
        try {
            // Save edited content back to DB so changes persist
            if (activeClip && editContent !== activeClip.content) {
                await invoke('update_clip_content', { id: activeClip.id, content: editContent }).catch(() => {});
            }
            await invoke('paste_and_close', { content: editContent, contentType: 'text' });
        }
        catch (e) { console.error('Paste failed:', e); }
    }

    function goBackToClips() {
        setView('clips');
        setTransforms([]);
        setActiveClip(null);
        resetToolState();
        setDiffClips([null, null]);
        setTimeout(() => searchRef.current?.focus(), 10);
    }

    function openNotes() {
        setView('notes');
        setTimeout(() => notesRef.current?.focus(), 50);
    }

    function saveNotes(text: string) {
        setNotes(text);
        localStorage.setItem('clipnova-quicknotes', text);
    }

    function toggleDiffSelect(clip: QuickClip) {
        setDiffClips(prev => {
            if (prev[0]?.id === clip.id) return [null, prev[1]];
            if (prev[1]?.id === clip.id) return [prev[0], null];
            if (!prev[0]) return [clip, prev[1]];
            if (!prev[1]) return [prev[0], clip];
            return [prev[1], clip];
        });
    }

    function showDiff() { if (diffClips[0] && diffClips[1]) setView('diff'); }

    function computeDiff(a: string, b: string) {
        const la = a.split('\n'), lb = b.split('\n');
        const result: Array<{ type: 'same' | 'add' | 'del'; text: string }> = [];
        let i = 0, j = 0;
        while (i < la.length || j < lb.length) {
            if (i < la.length && j < lb.length && la[i] === lb[j]) { result.push({ type: 'same', text: la[i] }); i++; j++; }
            else if (i < la.length && (j >= lb.length || la[i] !== lb[j])) { result.push({ type: 'del', text: la[i] }); i++; }
            else { result.push({ type: 'add', text: lb[j] }); j++; }
        }
        return result;
    }

    // ── Keyboard hook ──
    useQuickPasteKeyboard({
        filtered, selectedIndex, setSelectedIndex, view, tab,
        transforms, transformIndex, setTransformIndex,
        activeClip, transforming, toolInput, toolResult, activeTool,
        editContent, diffClips, searchRef,
        pasteClip, openTransforms, applyTransform, openEdit,
        goBackToClips, openNotes, showDiff, runTool, pasteToolResult,
        pasteEdited, setTab, setToolbarExpanded,
    });

    // ── Scroll selected into view ──
    useEffect(() => {
        if (view === 'clips') {
            const el = listRef.current?.children[selectedIndex] as HTMLElement;
            el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
    }, [selectedIndex, view]);

    useEffect(() => {
        if (view === 'transforms') {
            const el = transformListRef.current?.children[transformIndex] as HTMLElement;
            el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
    }, [transformIndex, view]);

    // ── Helpers ──

    function getTypeEmoji(type: string) {
        switch (type) {
            case 'image': return '\u{1F5BC}\uFE0F';
            case 'link': return '\u{1F517}';
            case 'code': return '\u27E8\u27E9';
            case 'file': return '\u{1F4C4}';
            default: return '\u{1F4DD}';
        }
    }

    function formatPreview(clip: QuickClip): string {
        if (clip.content_type === 'image') return t('types.image');
        const text = clip.content.slice(0, 200).replace(/\n/g, ' ').trim();
        return text || t('qp.empty');
    }

    function timeAgo(ts: number): string {
        const d = Date.now() - ts;
        const m = Math.floor(d / 60000);
        if (m < 1) return t('qp.justNow');
        if (m < 60) return t('qp.minsAgo', { count: String(m) });
        const h = Math.floor(m / 60);
        if (h < 24) return t('qp.hoursAgo', { count: String(h) });
        return t('qp.daysAgo', { count: String(Math.floor(h / 24)) });
    }

    function isUrl(s: string): boolean { return /^https?:\/\//i.test(s.trim()); }

    function detectColor(s: string): string | null {
        if (/^#([0-9a-f]{3,8})$/i.test(s.trim())) return s.trim();
        if (/^rgb\(\s*\d+/i.test(s.trim())) return s.trim();
        return null;
    }

    // ══════════════════════════ RENDER ══════════════════════════

    return (
        <div className={`qp ${toolbarExpanded ? 'qp--tools-expanded' : ''}`} data-tauri-drag-region>
            {/* ── Sidebar Toolbar ── */}
            <aside className="qp-toolbar">
                <div className="qp-toolbar__icons">
                    {sortedTools.map((tool, i) => (
                        <React.Fragment key={tool.id}>
                            {i > 0 && pinnedToolIds.includes(sortedTools[i - 1].id) && !pinnedToolIds.includes(tool.id) && (
                                <div className="qp-toolbar__separator" />
                            )}
                            <button
                                className={`qp-toolbar__btn ${activeTool?.id === tool.id ? 'qp-toolbar__btn--active' : ''} ${pinnedToolIds.includes(tool.id) ? 'qp-toolbar__btn--pinned' : ''}`}
                                title={t(tool.i18nKey)}
                                onClick={() => handleToolClick(tool, openNotes)}
                                onContextMenu={(e) => { e.preventDefault(); togglePinTool(tool.id); }}
                            >
                                {icons[tool.id]}
                            </button>
                        </React.Fragment>
                    ))}
                </div>
                <button
                    className="qp-toolbar__expand"
                    title={t('qp.tools.expand')}
                    onClick={() => {
                        if (view === 'tools-grid') { goBackToClips(); setToolbarExpanded(false); }
                        else { setView('tools-grid'); setToolbarExpanded(true); }
                    }}
                >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        {toolbarExpanded
                            ? <polyline points="15 18 9 12 15 6" />
                            : <polyline points="9 6 15 12 9 18" />
                        }
                    </svg>
                </button>
            </aside>

            {/* ── Main Content ── */}
            <div className="qp-main">
                {/* Header */}
                <div className="qp-header">
                    <div className="qp-header__left">
                        <span className="qp-header__logo">
                            <svg width="16" height="16" viewBox="0 0 32 32" fill="none">
                                <rect x="6" y="6" width="20" height="23" rx="3" stroke="currentColor" strokeWidth="1.8" fill="none" opacity="0.6" />
                                <path d="M12 3h8a2 2 0 012 2v2H10V5a2 2 0 012-2z" fill="currentColor" opacity="0.8" />
                                <path d="M16 11L17.2 15.2L21 16L17.2 16.8L16 21L14.8 16.8L11 16L14.8 15.2Z" fill="currentColor" opacity="0.95" />
                            </svg>
                        </span>
                        <span className="qp-header__title">
                            {view === 'clips' ? t('qp.title') : view === 'transforms' ? t('qp.smartPaste') : view === 'edit' ? t('qp.edit') : activeTool ? t(activeTool.i18nKey) : t('qp.title')}
                        </span>
                    </div>
                    <div className="qp-header__right">
                        {view === 'clips' && (
                            <div className="qp-tabs">
                                <button className={`qp-tab ${tab === 'recent' ? 'qp-tab--active' : ''}`} onClick={() => setTab('recent')}>
                                    {t('qp.recent')}
                                </button>
                                <button className={`qp-tab ${tab === 'pinned' ? 'qp-tab--active' : ''}`} onClick={() => setTab('pinned')}>
                                    {t('qp.pinned')}
                                </button>
                            </div>
                        )}
                        {view !== 'clips' && (
                            <button className="qp-back-btn" onClick={goBackToClips}>
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="14" height="14"><polyline points="15 18 9 12 15 6" /></svg>
                                {t('qp.back')}
                            </button>
                        )}
                        <span className="qp-header__count">{view === 'clips' ? filtered.length : view === 'transforms' ? transforms.length : ''}</span>
                    </div>
                </div>

                {/* ─── Full Tools Grid ─── */}
                {view === 'tools-grid' && (
                    <div className="qp-tools-full">
                        <div className="qp-tools-full__header">
                            <span>{'\u{1F527}'}</span>
                            <span>{t('qp.tools.expand')}</span>
                        </div>
                        <div className="qp-tools-full__grid">
                            {sortedTools.map(tool => (
                                <button
                                    key={tool.id}
                                    className={`qp-tools-full__item ${pinnedToolIds.includes(tool.id) ? 'qp-tools-full__item--pinned' : ''}`}
                                    onClick={() => handleToolClick(tool, openNotes)}
                                    onContextMenu={(e) => { e.preventDefault(); togglePinTool(tool.id); }}
                                >
                                    <span className="qp-tools-full__icon">{icons[tool.id]}</span>
                                    <span className="qp-tools-full__name">{pinnedToolIds.includes(tool.id) ? '\u{1F4CC} ' : ''}{t(tool.i18nKey)}</span>
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                {/* Search */}
                {view === 'clips' && (
                    <div className="qp-search">
                        <svg className="qp-search__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
                        <input ref={searchRef} type="text" className="qp-search__input" placeholder={t('qp.search')} value={search} onChange={e => setSearch(e.target.value)} />
                    </div>
                )}

                {/* ─── Clip List ─── */}
                {view === 'clips' && (
                    <div className="qp-list" ref={listRef}>
                        {loading && <div className="qp-empty"><div className="qp-spinner" /></div>}
                        {!loading && filtered.length === 0 && (
                            <div className="qp-empty">{tab === 'pinned' ? t('qp.noPinned') : t('qp.noResults')}</div>
                        )}
                        {filtered.map((clip, i) => {
                            const color = detectColor(clip.content);
                            const url = isUrl(clip.content);
                            return (
                                <div
                                    key={clip.id}
                                    className={`qp-item ${i === selectedIndex ? 'qp-item--selected' : ''} ${clip.pinned ? 'qp-item--pinned' : ''} ${diffClips[0]?.id === clip.id || diffClips[1]?.id === clip.id ? 'qp-item--diff' : ''}`}
                                    onClick={(e) => e.ctrlKey ? toggleDiffSelect(clip) : pasteClip(clip)}
                                    onMouseEnter={() => setSelectedIndex(i)}
                                >
                                    <span className="qp-item__index">{i < 9 ? i + 1 : ''}</span>
                                    {clip.content_type === 'image' && thumbCache[clip.id] ? (
                                        <img className="qp-item__thumb" src={thumbCache[clip.id]} alt="" />
                                    ) : (
                                        <span className="qp-item__icon">{getTypeEmoji(clip.content_type)}</span>
                                    )}
                                    <div className="qp-item__body">
                                        <div className="qp-item__text">
                                            {color && <span className="qp-color-dot" style={{ background: color }} />}
                                            {url && clip.source_title ? clip.source_title : formatPreview(clip)}
                                        </div>
                                        <div className="qp-item__meta">
                                            <span>{timeAgo(clip.created_at)}</span>
                                            {clip.source_app && <span>{'\u2022'} {clip.source_app}</span>}
                                            {url && (() => { try { return <span className="qp-item__url-host">{new URL(clip.content.trim()).hostname}</span>; } catch { return null; } })()}
                                            {clip.ai_category && <span className="qp-item__cat">{clip.ai_category}</span>}
                                            {clip.pinned && <span>{'\u{1F4CC}'}</span>}
                                            {clip.favorited && <span>{'\u2B50'}</span>}
                                        </div>
                                    </div>
                                    <div className="qp-item__actions">
                                        <button className="qp-item__action" title={t('qp.edit')} onClick={(e) => { e.stopPropagation(); openEdit(clip); }}>
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 20h9" /><path d="M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z" /></svg>
                                        </button>
                                        <button className="qp-item__action" title={t('qp.smartPaste')} onClick={(e) => { e.stopPropagation(); openTransforms(clip); }}>
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2l2.09 6.26L20 10l-4.91 3.74L17.18 20 12 16.27 6.82 20l2.09-6.26L4 10l5.91-1.74z" /></svg>
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}

                {/* ─── Tool Input ─── */}
                {view === 'tool-input' && activeTool && (
                    <div className="qp-panel">
                        <div className="qp-panel__header">
                            <span className="qp-panel__icon">{icons[activeTool.id]}</span>
                            <span>{t(activeTool.i18nKey)}</span>
                        </div>
                        <input ref={toolInputRef} type="text" className="qp-search__input" placeholder={activeTool.inputPlaceholder} value={toolInput} onChange={e => setToolInput(e.target.value)} style={{ margin: '8px 0' }} />
                        <div className="qp-panel__hint">{t('qp.enterRun')}</div>
                    </div>
                )}

                {/* ─── Tool Result ─── */}
                {view === 'tool-result' && (
                    <div className="qp-panel">
                        {activeTool?.id === 'eyedropper' && (() => {
                            const hexMatch = toolResult.match(/#[0-9a-fA-F]{6}/);
                            return hexMatch ? (
                                <div className="qp-color-preview" style={{ background: hexMatch[0] }}>
                                    <span className="qp-color-preview__hex">{hexMatch[0]}</span>
                                </div>
                            ) : null;
                        })()}
                        <pre className="qp-result">{toolResult}</pre>
                        <div className="qp-panel__hint">{t('qp.enterPaste')}</div>
                    </div>
                )}

                {/* ─── Inline Edit ─── */}
                {view === 'edit' && activeClip && (
                    <div className="qp-panel">
                        {activeClip.content_type === 'image' ? (
                            <div className="qp-image-edit">
                                {thumbCache[activeClip.id] ? (
                                    <img className="qp-image-edit__preview" src={thumbCache[activeClip.id]} alt="" />
                                ) : (
                                    <div className="qp-image-edit__loading"><div className="qp-spinner" /></div>
                                )}
                                <div className="qp-image-edit__actions">
                                    <button className="qp-image-edit__btn" onClick={() => pasteClip(activeClip)}>
                                        {'\u{1F4CB}'} {t('qp.pasteHint')}
                                    </button>
                                    <button className="qp-image-edit__btn qp-image-edit__btn--edit" onClick={() => {
                                        invoke('focus_main_and_edit_image', { clipId: activeClip.id }).catch(() => {
                                            invoke('show_main_window').catch(() => { });
                                        });
                                    }}>
                                        {'\u{1F3A8}'} {t('clipDetail.editImage')}
                                    </button>
                                </div>
                                <div className="qp-panel__hint">{t('qp.enterPaste')}</div>
                            </div>
                        ) : (
                            <>
                                <textarea ref={editRef} className="qp-edit-textarea" value={editContent} onChange={e => setEditContent(e.target.value)} rows={8} />
                                <div className="qp-panel__hint">{t('qp.ctrlEnter')}</div>
                            </>
                        )}
                    </div>
                )}

                {/* ─── Quick Notes ─── */}
                {view === 'notes' && (
                    <div className="qp-panel">
                        <div className="qp-panel__header"><span className="qp-panel__icon">{icons.notes}</span><span>{t('qp.tools.notes')}</span></div>
                        <textarea ref={notesRef} className="qp-edit-textarea" value={notes} onChange={e => saveNotes(e.target.value)} placeholder={t('qp.notesPlaceholder')} rows={10} />
                        <div className="qp-panel__hint">{t('qp.autoSaved')}</div>
                    </div>
                )}

                {/* ─── Transforms ─── */}
                {view === 'transforms' && (
                    <div className="qp-list qp-list--transforms" ref={transformListRef}>
                        {transforming && <div className="qp-transform-loading"><div className="qp-spinner" /><span>{t('qp.aiProcessing')}</span></div>}
                        {!transforming && transforms.map((tr, i) => (
                            <div key={tr.id} className={`qp-item qp-item--transform ${i === transformIndex ? 'qp-item--selected' : ''}`} onClick={() => applyTransform(tr)} onMouseEnter={() => setTransformIndex(i)}>
                                <span className="qp-item__icon">{tr.icon}</span>
                                <div className="qp-item__body">
                                    <div className="qp-item__text">{tr.name}</div>
                                </div>
                                {tr.requires_ai && <span className="qp-ai-badge">AI</span>}
                            </div>
                        ))}
                    </div>
                )}

                {/* ─── Clip Diff ─── */}
                {view === 'diff' && diffClips[0] && diffClips[1] && (
                    <div className="qp-diff">
                        <div className="qp-diff__labels">
                            <span className="qp-diff__label qp-diff__label--a">A: {diffClips[0].content.slice(0, 30)}</span>
                            <span className="qp-diff__label qp-diff__label--b">B: {diffClips[1].content.slice(0, 30)}</span>
                        </div>
                        <div className="qp-diff__body">
                            {computeDiff(diffClips[0].content, diffClips[1].content).map((line, i) => (
                                <div key={i} className={`qp-diff__line qp-diff__line--${line.type}`}>
                                    <span className="qp-diff__marker">{line.type === 'add' ? '+' : line.type === 'del' ? '-' : ' '}</span>
                                    <span>{line.text || '\u00A0'}</span>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* Footer */}
                <div className="qp-footer">
                    {view === 'clips' && (
                        <>
                            <span>{'\u2191\u2193'} {t('qp.navHint')}</span>
                            <span>Enter {t('qp.pasteHint')}</span>
                            <span>{'\u2192'} {t('qp.smartPaste')}</span>
                            <span>E {t('qp.edit')}</span>
                            {diffClips[0] && diffClips[1] && <button className="qp-footer__diff-btn" onClick={showDiff}>{t('qp.diff')}</button>}
                            <span>Esc {t('qp.closeHint')}</span>
                        </>
                    )}
                    {view === 'transforms' && <><span>{'\u2191\u2193'} {t('qp.navHint')}</span><span>Enter</span><span>{'\u2190'} {t('qp.back')}</span></>}
                    {view === 'tool-input' && <><span>{t('qp.enterRun')}</span><span>Esc {t('qp.back')}</span></>}
                    {view === 'tool-result' && <><span>{t('qp.enterPaste')}</span><span>Esc {t('qp.back')}</span></>}
                    {view === 'edit' && <><span>{t('qp.ctrlEnter')}</span><span>Esc {t('qp.back')}</span></>}
                    {view === 'notes' && <><span>{t('qp.autoSaved')}</span><span>Esc {t('qp.back')}</span></>}
                    {view === 'diff' && <><span>Esc {t('qp.back')}</span></>}
                    {view === 'tools-grid' && <><span>Esc {t('qp.back')}</span></>}
                </div>
            </div>
        </div >
    );
}
