import { useState, useRef, useEffect } from 'react';
import {
    Bold, Italic, Underline, Strikethrough, AlignLeft,
    CaseSensitive, Hash, Braces, WrapText,
    Minimize2, Maximize2, Eye, EyeOff, Palette,
    ChevronDown, Copy, RotateCcw,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import type { ComposeBlock } from '../../lib/tauri';
import './BlockToolbar.css';

// ── Text Transforms (instant, no AI) ──
export function toUpperCase(s: string) { return s.toUpperCase(); }
export function toLowerCase(s: string) { return s.toLowerCase(); }
export function toTitleCase(s: string) {
    return s.replace(/\w\S*/g, t => t.charAt(0).toUpperCase() + t.slice(1).toLowerCase());
}
export function toSentenceCase(s: string) {
    return s.replace(/(^\s*\w|[.!?]\s+\w)/g, c => c.toUpperCase());
}
export function trimContent(s: string) {
    return s.split('\n').map(l => l.trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
export function reverseLines(s: string) {
    return s.split('\n').reverse().join('\n');
}
export function sortLinesAZ(s: string) {
    return s.split('\n').sort((a, b) => a.localeCompare(b)).join('\n');
}
export function sortLinesZA(s: string) {
    return s.split('\n').sort((a, b) => b.localeCompare(a)).join('\n');
}
export function deduplicateLines(s: string) {
    return [...new Set(s.split('\n'))].join('\n');
}
export function encodeBase64(s: string) {
    try { return btoa(unescape(encodeURIComponent(s))); } catch { return s; }
}
export function decodeBase64(s: string) {
    try { return decodeURIComponent(escape(atob(s.trim()))); } catch { return s; }
}
export function encodeURL(s: string) { return encodeURIComponent(s); }
export function decodeURL(s: string) {
    try { return decodeURIComponent(s); } catch { return s; }
}
export function encodeHTMLEntities(s: string) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
export function decodeHTMLEntities(s: string) {
    const el = document.createElement('div'); el.innerHTML = s; return el.textContent || s;
}

// ── Code tools ──
export function minifyCode(s: string) {
    return s.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
        .split('\n').map(l => l.trim()).filter(Boolean).join(' ');
}
export function beautifyCode(s: string) {
    let indent = 0;
    const lines = s.split(/[;{}]/).filter(Boolean);
    return lines.map(line => {
        const t = line.trim();
        if (!t) return '';
        if (t.endsWith('}') || t === '}') indent = Math.max(0, indent - 1);
        const result = '  '.repeat(indent) + t;
        if (t.endsWith('{')) indent++;
        return result;
    }).filter(Boolean).join('\n');
}

// ── Content stats ──
export function contentStats(s: string) {
    const words = s.split(/\s+/).filter(Boolean).length;
    const chars = s.length;
    const lines = s.split('\n').length;
    return { words, chars, lines };
}

interface BlockToolbarProps {
    block: ComposeBlock;
    onUpdate: (b: ComposeBlock) => void;
    onPinClip?: () => void;
}

type ToolSection = 'transform' | 'code' | 'encode' | null;

export function BlockToolbar({ block, onUpdate, onPinClip }: BlockToolbarProps) {
    const { t } = useI18n();
    const [openSection, setOpenSection] = useState<ToolSection>(null);
    const [showStats, setShowStats] = useState(false);
    const [showColor, setShowColor] = useState(false);
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const close = (e: MouseEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) {
                setOpenSection(null);
                setShowStats(false);
                setShowColor(false);
            }
        };
        document.addEventListener('mousedown', close);
        return () => document.removeEventListener('mousedown', close);
    }, []);

    const apply = (fn: (s: string) => string) => {
        onUpdate({ ...block, content: fn(block.content) });
    };

    const parseMeta = () => {
        try { return JSON.parse(block.meta); } catch { return {}; }
    };

    const setMeta = (patch: Record<string, any>) => {
        const m = { ...parseMeta(), ...patch };
        onUpdate({ ...block, meta: JSON.stringify(m) });
    };

    const meta = parseMeta();
    const stats = contentStats(block.content);
    const isCode = block.block_type === 'code';
    const isSep = block.block_type === 'separator';

    if (isSep) return null;

    const COLORS = ['#ff4444', '#ff8800', '#ffcc00', '#44cc44', '#4488ff', '#aa44ff', '#ff44aa', '#ffffff', '#888888', '#000000'];

    return (
        <div className="block-toolbar" ref={ref}>
            {/* Typography row */}
            <div className="block-toolbar__row">
                <button title="Bold" onClick={() => apply(s => `**${s}**`)}><Bold size={11} /></button>
                <button title="Italic" onClick={() => apply(s => `*${s}*`)}><Italic size={11} /></button>
                <button title="Underline" onClick={() => apply(s => `<u>${s}</u>`)}><Underline size={11} /></button>
                <button title="Strikethrough" onClick={() => apply(s => `~~${s}~~`)}><Strikethrough size={11} /></button>
                <span className="block-toolbar__sep" />

                <button
                    title={t('compose.toolbar.textColor')}
                    className={showColor ? 'active' : ''}
                    onClick={() => { setShowColor(!showColor); setOpenSection(null); }}
                >
                    <Palette size={11} />
                </button>

                <span className="block-toolbar__sep" />

                {/* Font style quick buttons */}
                <button
                    className={meta.fontFamily === 'serif' ? 'active' : ''}
                    title="Serif"
                    onClick={() => setMeta({ fontFamily: meta.fontFamily === 'serif' ? undefined : 'serif' })}
                >
                    <span style={{ fontFamily: 'Georgia', fontSize: 10, fontWeight: 700 }}>S</span>
                </button>
                <button
                    className={meta.fontFamily === 'mono' ? 'active' : ''}
                    title="Mono"
                    onClick={() => setMeta({ fontFamily: meta.fontFamily === 'mono' ? undefined : 'mono' })}
                >
                    <span style={{ fontFamily: 'monospace', fontSize: 10, fontWeight: 700 }}>M</span>
                </button>

                <span className="block-toolbar__sep" />

                {/* Line spacing */}
                <button
                    className={meta.lineHeight === 1.2 ? 'active' : ''}
                    title="Tight spacing"
                    onClick={() => setMeta({ lineHeight: meta.lineHeight === 1.2 ? undefined : 1.2 })}
                >
                    <span style={{ fontSize: 8, fontWeight: 900, letterSpacing: -1 }}>≡</span>
                </button>
                <button
                    className={meta.lineHeight === 2 ? 'active' : ''}
                    title="Loose spacing"
                    onClick={() => setMeta({ lineHeight: meta.lineHeight === 2 ? undefined : 2 })}
                >
                    <span style={{ fontSize: 8, fontWeight: 900, letterSpacing: 1 }}>☰</span>
                </button>

                {/* Indent */}
                <button
                    title="Indent (blockquote)"
                    onClick={() => apply(s => s.split('\n').map(l => `> ${l}`).join('\n'))}
                >
                    <span style={{ fontSize: 9, fontWeight: 900 }}>❯</span>
                </button>
                <button
                    title="Outdent"
                    onClick={() => apply(s => s.split('\n').map(l => l.replace(/^>\s?/, '')).join('\n'))}
                >
                    <span style={{ fontSize: 9, fontWeight: 900 }}>❮</span>
                </button>

                <span className="block-toolbar__sep" />

                {/* Transform dropdown */}
                <button
                    className={openSection === 'transform' ? 'active' : ''}
                    onClick={() => setOpenSection(openSection === 'transform' ? null : 'transform')}
                >
                    <CaseSensitive size={11} /> <ChevronDown size={8} />
                </button>

                {/* Encode dropdown */}
                <button
                    className={openSection === 'encode' ? 'active' : ''}
                    onClick={() => setOpenSection(openSection === 'encode' ? null : 'encode')}
                >
                    <Braces size={11} /> <ChevronDown size={8} />
                </button>

                {/* Code tools dropdown (only for code blocks) */}
                {isCode && (
                    <button
                        className={openSection === 'code' ? 'active' : ''}
                        onClick={() => setOpenSection(openSection === 'code' ? null : 'code')}
                    >
                        <Hash size={11} /> <ChevronDown size={8} />
                    </button>
                )}

                <span className="block-toolbar__sep" />

                <button title="Stats" className={showStats ? 'active' : ''} onClick={() => setShowStats(!showStats)}>
                    <AlignLeft size={11} />
                </button>

                {onPinClip && (
                    <button title={t('compose.toolbar.pinClip')} onClick={onPinClip}>📌</button>
                )}

                <button title="Copy" onClick={() => navigator.clipboard.writeText(block.content)}>
                    <Copy size={11} />
                </button>
            </div>

            {/* Color picker */}
            {showColor && (
                <div className="block-toolbar__dropdown block-toolbar__colors">
                    <div className="block-toolbar__color-row">
                        <span className="block-toolbar__color-label">{t('compose.toolbar.textColor')}</span>
                        {COLORS.map(c => (
                            <button
                                key={`tc-${c}`}
                                className={`block-toolbar__color-swatch ${meta.textColor === c ? 'active' : ''}`}
                                style={{ background: c }}
                                onClick={() => setMeta({ textColor: meta.textColor === c ? undefined : c })}
                            />
                        ))}
                        {meta.textColor && (
                            <button className="block-toolbar__color-reset" onClick={() => setMeta({ textColor: undefined })}>
                                <RotateCcw size={9} />
                            </button>
                        )}
                    </div>
                    <div className="block-toolbar__color-row">
                        <span className="block-toolbar__color-label">{t('compose.toolbar.bgColor')}</span>
                        {COLORS.map(c => (
                            <button
                                key={`bg-${c}`}
                                className={`block-toolbar__color-swatch ${meta.bgColor === c ? 'active' : ''}`}
                                style={{ background: c }}
                                onClick={() => setMeta({ bgColor: meta.bgColor === c ? undefined : c })}
                            />
                        ))}
                        {meta.bgColor && (
                            <button className="block-toolbar__color-reset" onClick={() => setMeta({ bgColor: undefined })}>
                                <RotateCcw size={9} />
                            </button>
                        )}
                    </div>
                </div>
            )}

            {/* Transform dropdown */}
            {openSection === 'transform' && (
                <div className="block-toolbar__dropdown">
                    <button onClick={() => apply(toUpperCase)}>UPPERCASE</button>
                    <button onClick={() => apply(toLowerCase)}>lowercase</button>
                    <button onClick={() => apply(toTitleCase)}>Title Case</button>
                    <button onClick={() => apply(toSentenceCase)}>Sentence case</button>
                    <hr />
                    <button onClick={() => apply(trimContent)}>Trim whitespace</button>
                    <button onClick={() => apply(reverseLines)}>Reverse lines</button>
                    <button onClick={() => apply(sortLinesAZ)}>Sort A→Z</button>
                    <button onClick={() => apply(sortLinesZA)}>Sort Z→A</button>
                    <button onClick={() => apply(deduplicateLines)}>Deduplicate lines</button>
                </div>
            )}

            {/* Encode/Decode dropdown */}
            {openSection === 'encode' && (
                <div className="block-toolbar__dropdown">
                    <button onClick={() => apply(encodeBase64)}>Encode Base64</button>
                    <button onClick={() => apply(decodeBase64)}>Decode Base64</button>
                    <hr />
                    <button onClick={() => apply(encodeURL)}>URL Encode</button>
                    <button onClick={() => apply(decodeURL)}>URL Decode</button>
                    <hr />
                    <button onClick={() => apply(encodeHTMLEntities)}>HTML Encode</button>
                    <button onClick={() => apply(decodeHTMLEntities)}>HTML Decode</button>
                </div>
            )}

            {/* Code tools dropdown */}
            {openSection === 'code' && isCode && (
                <div className="block-toolbar__dropdown">
                    <button onClick={() => setMeta({ lineNumbers: !meta.lineNumbers })}>
                        {meta.lineNumbers ? <EyeOff size={10} /> : <Eye size={10} />}
                        {meta.lineNumbers ? 'Hide line numbers' : 'Show line numbers'}
                    </button>
                    <button onClick={() => setMeta({ wrap: !meta.wrap })}>
                        <WrapText size={10} />
                        {meta.wrap ? 'No wrap' : 'Wrap lines'}
                    </button>
                    <hr />
                    <button onClick={() => apply(minifyCode)}>
                        <Minimize2 size={10} /> Minify
                    </button>
                    <button onClick={() => apply(beautifyCode)}>
                        <Maximize2 size={10} /> Beautify
                    </button>
                </div>
            )}

            {/* Stats bar */}
            {showStats && (
                <div className="block-toolbar__stats">
                    <span>{stats.words} words</span>
                    <span>{stats.chars} chars</span>
                    <span>{stats.lines} lines</span>
                </div>
            )}
        </div>
    );
}
