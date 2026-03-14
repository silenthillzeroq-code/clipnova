import { useState, useEffect, useRef, useCallback } from 'react';
import { ChevronLeft, Eye, Edit3, History, Save, Bold, Italic, Code, Link, List, CheckSquare, Heading1, Heading2, Quote, Minus, Download } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { AnimatePresence } from 'framer-motion';
import { useI18n } from '../../i18n';
import { useNotesStore } from '../../store/notesStore';
import { getImageOriginal } from '../../lib/tauri';
import { ClipInsertPreview } from './ClipInsertPreview';
import { MermaidBlock } from './MermaidBlock';
import './NoteEditor.css';

// Resolves file:// clip IDs to actual images in markdown preview
function NoteImage({ src, alt, ...props }: React.ImgHTMLAttributes<HTMLImageElement>) {
    const [resolved, setResolved] = useState(src || '');
    useEffect(() => {
        if (src?.startsWith('file://')) {
            const clipId = src.replace('file://', '');
            getImageOriginal(clipId)
                .then(base64 => {
                    if (base64) setResolved(base64.startsWith('data:') ? base64 : `data:image/png;base64,${base64}`);
                })
                .catch(() => {});
        } else {
            setResolved(src || '');
        }
    }, [src]);
    return <img src={resolved} alt={alt || ''} {...props} style={{ maxWidth: '100%', borderRadius: 6 }} />;
}

interface NoteEditorProps {
    onBack: () => void;
    onShowHistory: () => void;
}

type ViewMode = 'edit' | 'preview' | 'split';

export function NoteEditor({ onBack, onShowHistory }: NoteEditorProps) {
    const { t } = useI18n();
    const { activeNote, saveNote, saveVersion, pendingInsertClip, setPendingInsertClip } = useNotesStore();

    const [title, setTitle] = useState(activeNote?.title ?? '');
    const [content, setContent] = useState(activeNote?.content ?? '');
    const [viewMode, setViewMode] = useState<ViewMode>('split');
    const [saved, setSaved] = useState(true);
    const [focusMode, setFocusMode] = useState(false);
    const [exportOpen, setExportOpen] = useState(false);

    const editorRef = useRef<HTMLTextAreaElement>(null);
    const exportRef = useRef<HTMLDivElement>(null);
    const autoSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const lastSavedContent = useRef(activeNote?.content ?? '');
    const lastSavedTitle = useRef(activeNote?.title ?? '');
    const cursorPos = useRef<{ start: number; end: number }>({ start: 0, end: 0 });

    // Sync when activeNote changes
    useEffect(() => {
        if (activeNote) {
            setTitle(activeNote.title);
            setContent(activeNote.content);
            lastSavedContent.current = activeNote.content;
            lastSavedTitle.current = activeNote.title;
            setSaved(true);
        }
    }, [activeNote?.id]);

    // Auto-focus editor textarea on mount and when switching to edit/split mode
    useEffect(() => {
        if ((viewMode === 'edit' || viewMode === 'split') && editorRef.current) {
            requestAnimationFrame(() => editorRef.current?.focus());
        }
    }, [viewMode, activeNote?.id]);

    // Focus editor helper — used by shortcuts and after clip insert
    const focusEditor = useCallback(() => {
        const el = editorRef.current;
        if (el) {
            el.focus();
            const pos = cursorPos.current.end;
            el.setSelectionRange(pos, pos);
        }
    }, []);

    // Track unsaved changes
    useEffect(() => {
        const changed = content !== lastSavedContent.current || title !== lastSavedTitle.current;
        setSaved(!changed);
    }, [content, title]);

    // Auto-save every 30 seconds
    useEffect(() => {
        if (!activeNote) return;
        autoSaveTimer.current = setInterval(async () => {
            if (content !== lastSavedContent.current || title !== lastSavedTitle.current) {
                await doSave(true);
            }
        }, 30000);
        return () => {
            if (autoSaveTimer.current) clearInterval(autoSaveTimer.current);
        };
    }, [activeNote?.id, content, title]);

    const doSave = useCallback(async (isAuto = false) => {
        if (!activeNote) return;
        await saveNote(activeNote.id, title, content);
        await saveVersion(activeNote.id, title, content, isAuto);
        lastSavedContent.current = content;
        lastSavedTitle.current = title;
        setSaved(true);
    }, [activeNote, title, content, saveNote, saveVersion]);

    // Track cursor position so toolbar/shortcuts always know where to insert
    const syncCursor = useCallback(() => {
        const el = editorRef.current;
        if (el) cursorPos.current = { start: el.selectionStart, end: el.selectionEnd };
    }, []);

    // Toolbar formatting helpers
    const insertMarkdown = useCallback((prefix: string, suffix = '', placeholder = '') => {
        const el = editorRef.current;
        if (!el) return;
        // Use live selection if focused, otherwise fallback to saved cursor
        const start = document.activeElement === el ? el.selectionStart : cursorPos.current.start;
        const end = document.activeElement === el ? el.selectionEnd : cursorPos.current.end;
        const selected = content.slice(start, end) || placeholder;
        const newText = content.slice(0, start) + prefix + selected + suffix + content.slice(end);
        setContent(newText);
        const selectStart = start + prefix.length;
        const selectEnd = selectStart + selected.length;
        setTimeout(() => {
            el.focus();
            el.setSelectionRange(selectStart, selectEnd);
            cursorPos.current = { start: selectStart, end: selectEnd };
        }, 0);
    }, [content]);

    // Tab key: insert tab instead of moving focus
    const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (e.key === 'Tab') {
            e.preventDefault();
            const el = editorRef.current;
            if (!el) return;
            const start = el.selectionStart;
            const end = el.selectionEnd;
            const newText = content.slice(0, start) + '    ' + content.slice(end);
            setContent(newText);
            setTimeout(() => {
                el.selectionStart = el.selectionEnd = start + 4;
                cursorPos.current = { start: start + 4, end: start + 4 };
            }, 0);
        }
    }, [content]);

    // Save on back — auto-save unsaved changes before navigating away
    const handleBack = useCallback(async () => {
        if (activeNote && (content !== lastSavedContent.current || title !== lastSavedTitle.current)) {
            await saveNote(activeNote.id, title, content);
            await saveVersion(activeNote.id, title, content, true);
        }
        onBack();
    }, [activeNote, content, title, saveNote, saveVersion, onBack]);

    // Keyboard shortcuts
    useEffect(() => {
        const handler = (e: KeyboardEvent) => {
            if (e.ctrlKey && e.key === 's') {
                e.preventDefault();
                doSave(false);
            }
            if (e.ctrlKey && !e.shiftKey && e.key === 'b') {
                e.preventDefault();
                insertMarkdown('**', '**', 'bold');
            }
            if (e.ctrlKey && !e.shiftKey && e.key === 'i') {
                e.preventDefault();
                insertMarkdown('*', '*', 'italic');
            }
            if (e.ctrlKey && !e.shiftKey && e.key === 'k') {
                e.preventDefault();
                insertMarkdown('[', '](url)', 'text');
            }
            if (e.ctrlKey && e.shiftKey && e.key === 'F') {
                e.preventDefault();
                setFocusMode(f => !f);
            }
            if (e.ctrlKey && e.shiftKey && e.key === 'H') {
                e.preventDefault();
                onShowHistory();
            }
            if (e.ctrlKey && e.key === 'p') {
                e.preventDefault();
                setViewMode(m => m === 'preview' ? 'edit' : 'preview');
            }
            if (e.key === 'Escape') {
                if (focusMode) setFocusMode(false);
                else handleBack();
            }
            // Alt+Right — focus editor textarea
            if (e.altKey && e.key === 'ArrowRight') {
                e.preventDefault();
                focusEditor();
            }
            // Alt+Left — focus clip list panel
            if (e.altKey && e.key === 'ArrowLeft') {
                e.preventDefault();
                const listPanel = document.querySelector('.app__list-panel') as HTMLElement;
                const focusTarget = listPanel?.querySelector<HTMLElement>('[data-index], .clip-card, input, button');
                focusTarget?.focus();
            }
        };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [doSave, handleBack, onShowHistory, focusMode, insertMarkdown, focusEditor]);

    const toolbarActions: ({ icon: React.ReactNode; action: () => void; title: string } | 'sep')[] = [
        { icon: <Heading1 size={14} />, action: () => insertMarkdown('# ', '', 'Heading'), title: 'H1' },
        { icon: <Heading2 size={14} />, action: () => insertMarkdown('## ', '', 'Heading'), title: 'H2' },
        'sep',
        { icon: <Bold size={14} />, action: () => insertMarkdown('**', '**', 'bold'), title: 'Bold (Ctrl+B)' },
        { icon: <Italic size={14} />, action: () => insertMarkdown('*', '*', 'italic'), title: 'Italic (Ctrl+I)' },
        { icon: <Code size={14} />, action: () => insertMarkdown('`', '`', 'code'), title: 'Inline Code' },
        { icon: <Link size={14} />, action: () => insertMarkdown('[', '](url)', 'text'), title: 'Link (Ctrl+K)' },
        'sep',
        { icon: <List size={14} />, action: () => insertMarkdown('- ', '', 'item'), title: 'List' },
        { icon: <CheckSquare size={14} />, action: () => insertMarkdown('- [ ] ', '', 'task'), title: 'Checklist' },
        { icon: <Quote size={14} />, action: () => insertMarkdown('> ', '', 'quote'), title: 'Quote' },
        { icon: <Minus size={14} />, action: () => insertMarkdown('\n---\n'), title: 'Divider' },
    ];

    const wordCount = content.split(/\s+/).filter(Boolean).length;
    const charCount = content.length;
    const readTime = Math.max(1, Math.ceil(wordCount / 200));

    // ─── Export helpers ───
    const exportMarkdown = useCallback(() => {
        const blob = new Blob([`# ${title}\n\n${content}`], { type: 'text/markdown;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${title || 'note'}.md`;
        a.click();
        URL.revokeObjectURL(url);
        setExportOpen(false);
    }, [title, content]);

    const exportHtml = useCallback(() => {
        const previewEl = document.querySelector('.note-editor__preview.markdown-body');
        const bodyHtml = previewEl?.innerHTML ?? `<p>${content}</p>`;
        const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${title || 'Note'}</title>
<style>
body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 800px; margin: 40px auto; padding: 0 20px; color: #333; line-height: 1.6; }
h1, h2, h3 { color: #111; }
pre { background: #f5f5f5; padding: 12px; border-radius: 6px; overflow-x: auto; }
code { background: #f0f0f0; padding: 2px 4px; border-radius: 3px; font-size: 0.9em; }
blockquote { border-left: 3px solid #ddd; margin-left: 0; padding-left: 16px; color: #666; }
table { border-collapse: collapse; width: 100%; }
th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
</style>
</head>
<body>
<h1>${title || 'Note'}</h1>
${bodyHtml}
</body>
</html>`;
        const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${title || 'note'}.html`;
        a.click();
        URL.revokeObjectURL(url);
        setExportOpen(false);
    }, [title, content]);

    const exportPdf = useCallback(() => {
        const previewEl = document.querySelector('.note-editor__preview.markdown-body');
        const bodyHtml = previewEl?.innerHTML ?? `<p>${content}</p>`;
        const printWin = window.open('', '_blank', 'width=800,height=600');
        if (!printWin) return;
        printWin.document.write(`<!DOCTYPE html>
<html><head><title>${title || 'Note'}</title>
<style>
body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 700px; margin: 20px auto; color: #333; line-height: 1.6; }
h1, h2, h3 { color: #111; }
pre { background: #f5f5f5; padding: 12px; border-radius: 6px; overflow-x: auto; }
code { background: #f0f0f0; padding: 2px 4px; border-radius: 3px; }
blockquote { border-left: 3px solid #ddd; margin-left: 0; padding-left: 16px; color: #666; }
table { border-collapse: collapse; width: 100%; }
th, td { border: 1px solid #ddd; padding: 8px; }
</style></head><body>
<h1>${title || 'Note'}</h1>
${bodyHtml}
</body></html>`);
        printWin.document.close();
        printWin.onload = () => { printWin.print(); printWin.close(); };
        setExportOpen(false);
    }, [title, content]);

    // Close export dropdown on outside click
    useEffect(() => {
        if (!exportOpen) return;
        const handler = (e: MouseEvent) => {
            if (exportRef.current && !exportRef.current.contains(e.target as Node)) {
                setExportOpen(false);
            }
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [exportOpen]);

    const handleInsertFromClip = useCallback((text: string) => {
        const el = editorRef.current;
        if (el) {
            const start = el.selectionStart;
            const newContent = content.slice(0, start) + text + content.slice(start);
            setContent(newContent);
            const newPos = start + text.length;
            cursorPos.current = { start: newPos, end: newPos };
            // Use multiple rAF to ensure focus after overlay unmounts
            setPendingInsertClip(null);
            requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                    el.focus();
                    el.setSelectionRange(newPos, newPos);
                });
            });
        } else {
            setContent(prev => prev + text);
            setPendingInsertClip(null);
        }
    }, [content, setPendingInsertClip]);

    if (!activeNote) return null;

    return (
        <div className={`note-editor ${focusMode ? 'note-editor--focus' : ''}`}>
            {/* Focus Mode floating bar */}
            {focusMode && (
                <div className="note-editor__focus-bar">
                    <span className="note-editor__focus-label">FOCUS</span>
                    <span className={`note-editor__save-status ${saved ? '' : 'note-editor__save-status--unsaved'}`}>
                        {saved ? t('notes.saved') : t('notes.unsaved')}
                    </span>
                    <span className="note-editor__focus-stats">{wordCount} {t('notes.words')}</span>
                    <button className="note-editor__focus-exit" onClick={() => setFocusMode(false)} title="Escape">
                        ESC
                    </button>
                </div>
            )}

            {/* Top Bar */}
            {!focusMode && (
                <div className="note-editor__topbar">
                    <button className="note-editor__back" onClick={handleBack} title="Escape">
                        <ChevronLeft size={16} />
                    </button>
                    <input
                        className="note-editor__title-input"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder={t('notes.untitled')}
                    />
                    <div className="note-editor__topbar-actions">
                        <span className={`note-editor__save-status ${saved ? '' : 'note-editor__save-status--unsaved'}`}>
                            {saved ? t('notes.saved') : t('notes.unsaved')}
                        </span>
                        <button
                            className="note-editor__btn"
                            onClick={() => doSave(false)}
                            title="Ctrl+S"
                        >
                            <Save size={14} />
                        </button>
                        <button
                            className="note-editor__btn"
                            onClick={onShowHistory}
                            title="Ctrl+Shift+H"
                        >
                            <History size={14} />
                        </button>

                        <div className="note-editor__export-wrap" ref={exportRef}>
                            <button
                                className="note-editor__btn"
                                onClick={() => setExportOpen(o => !o)}
                                title={t('notes.export')}
                            >
                                <Download size={14} />
                            </button>
                            {exportOpen && (
                                <div className="note-editor__export-dropdown">
                                    <button onClick={exportMarkdown}>{t('notes.exportMd')}</button>
                                    <button onClick={exportHtml}>{t('notes.exportHtml')}</button>
                                    <button onClick={exportPdf}>{t('notes.exportPdf')}</button>
                                </div>
                            )}
                        </div>

                        <div className="note-editor__view-toggle">
                            <button
                                className={viewMode === 'edit' ? 'active' : ''}
                                onClick={() => setViewMode('edit')}
                                title={t('notes.editMode')}
                            >
                                <Edit3 size={12} />
                            </button>
                            <button
                                className={viewMode === 'split' ? 'active' : ''}
                                onClick={() => setViewMode('split')}
                                title={t('notes.splitMode')}
                            >
                                <span style={{ fontSize: 10, fontWeight: 800 }}>⫿</span>
                            </button>
                            <button
                                className={viewMode === 'preview' ? 'active' : ''}
                                onClick={() => setViewMode('preview')}
                                title="Ctrl+P"
                            >
                                <Eye size={12} />
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Toolbar */}
            {(viewMode === 'edit' || viewMode === 'split') && !focusMode && (
                <div className="note-editor__toolbar">
                    {toolbarActions.map((item, i) =>
                        item === 'sep' ? (
                            <span key={i} className="note-editor__tool-sep" />
                        ) : (
                            <button
                                key={i}
                                className="note-editor__tool-btn"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={item.action}
                                title={item.title}
                            >
                                {item.icon}
                            </button>
                        )
                    )}
                </div>
            )}

            {/* Editor Body */}
            <div className={`note-editor__body note-editor__body--${viewMode}`}>
                {(viewMode === 'edit' || viewMode === 'split') && (
                    <textarea
                        ref={editorRef}
                        className="note-editor__textarea"
                        value={content}
                        onChange={(e) => setContent(e.target.value)}
                        onSelect={syncCursor}
                        onClick={syncCursor}
                        onKeyUp={syncCursor}
                        onKeyDown={handleKeyDown}
                        placeholder={t('notes.startWriting')}
                        spellCheck
                    />
                )}
                {(viewMode === 'preview' || viewMode === 'split') && (
                    <div className="note-editor__preview markdown-body">
                        <ReactMarkdown
                            remarkPlugins={[remarkGfm]}
                            rehypePlugins={[rehypeHighlight]}
                            components={{
                                code({ className, children, ...props }) {
                                    const lang = className?.replace('language-', '');
                                    if (lang === 'mermaid') {
                                        return <MermaidBlock code={String(children).replace(/\n$/, '')} />;
                                    }
                                    return <code className={className} {...props}>{children}</code>;
                                },
                                img({ src, alt, ...props }) {
                                    return <NoteImage src={src} alt={alt} {...props} />;
                                },
                            }}
                        >
                            {content || `*${t('notes.emptyPreview')}*`}
                        </ReactMarkdown>
                    </div>
                )}
            </div>

            {/* Status Bar */}
            {!focusMode && (
                <div className="note-editor__statusbar">
                    <span>{wordCount} {t('notes.words')}</span>
                    <span>{charCount} {t('notes.chars')}</span>
                    <span>~{readTime} {t('notes.minRead')}</span>
                    <span className="note-editor__statusbar-right">
                        Ctrl+S {t('notes.toSave')}
                    </span>
                </div>
            )}

            {/* Clip Insert Preview Overlay */}
            <AnimatePresence>
                {pendingInsertClip && (
                    <ClipInsertPreview
                        clip={pendingInsertClip}
                        onInsert={handleInsertFromClip}
                        onClose={() => setPendingInsertClip(null)}
                    />
                )}
            </AnimatePresence>
        </div>
    );
}
