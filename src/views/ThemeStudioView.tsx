import { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Palette, RotateCcw, Save, Upload, Eye, Copy, Check } from 'lucide-react';
import { useThemeStore } from '../store/themeStore';
import { themes } from '../styles/themes';
import { useI18n } from '../i18n';
import './ThemeStudioView.css';

interface ColorVar {
    key: string;
    label: string;
    group: string;
}

const EDITABLE_VARS: ColorVar[] = [
    // Core
    { key: '--bg', label: 'Background', group: 'Core' },
    { key: '--surface', label: 'Surface', group: 'Core' },
    { key: '--border', label: 'Border', group: 'Core' },
    { key: '--text', label: 'Text', group: 'Core' },
    { key: '--text-muted', label: 'Text Muted', group: 'Core' },
    // Accent
    { key: '--accent', label: 'Accent', group: 'Accent' },
    { key: '--accent-hover', label: 'Accent Hover', group: 'Accent' },
    { key: '--accent-text', label: 'Accent Text', group: 'Accent' },
    { key: '--danger', label: 'Danger', group: 'Accent' },
    // Semantic
    { key: '--color-primary', label: 'Primary', group: 'Semantic' },
    { key: '--color-secondary', label: 'Secondary', group: 'Semantic' },
    { key: '--color-success', label: 'Success', group: 'Semantic' },
    { key: '--color-warning', label: 'Warning', group: 'Semantic' },
    { key: '--color-danger', label: 'Danger', group: 'Semantic' },
    // Backgrounds
    { key: '--color-bg-base', label: 'BG Base', group: 'Backgrounds' },
    { key: '--color-bg-elevated', label: 'BG Elevated', group: 'Backgrounds' },
    // Text
    { key: '--color-text-primary', label: 'Text Primary', group: 'Text' },
    { key: '--color-text-secondary', label: 'Text Secondary', group: 'Text' },
    { key: '--color-text-muted', label: 'Text Muted', group: 'Text' },
    // Badges
    { key: '--badge-text', label: 'Badge Text', group: 'Badges' },
    { key: '--badge-image', label: 'Badge Image', group: 'Badges' },
    { key: '--badge-link', label: 'Badge Link', group: 'Badges' },
    { key: '--badge-code', label: 'Badge Code', group: 'Badges' },
];

const GROUPS = [...new Set(EDITABLE_VARS.map(v => v.group))];

function getComputedVar(key: string): string {
    const raw = getComputedStyle(document.documentElement).getPropertyValue(key).trim();
    return raw || '#000000';
}

function colorToHex(color: string): string {
    if (color.startsWith('#') && (color.length === 7 || color.length === 4)) return color;
    if (color.startsWith('rgba') || color.startsWith('rgb')) {
        const m = color.match(/[\d.]+/g);
        if (m && m.length >= 3) {
            const r = Math.round(parseFloat(m[0]));
            const g = Math.round(parseFloat(m[1]));
            const b = Math.round(parseFloat(m[2]));
            return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
        }
    }
    // Fallback: use a temp element
    const tmp = document.createElement('div');
    tmp.style.color = color;
    document.body.appendChild(tmp);
    const computed = getComputedStyle(tmp).color;
    document.body.removeChild(tmp);
    const m2 = computed.match(/[\d.]+/g);
    if (m2 && m2.length >= 3) {
        const r = Math.round(parseFloat(m2[0]));
        const g = Math.round(parseFloat(m2[1]));
        const b = Math.round(parseFloat(m2[2]));
        return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
    }
    return '#000000';
}

export function ThemeStudioView() {
    const { t } = useI18n();
    const { currentTheme, setTheme } = useThemeStore();
    const [overrides, setOverrides] = useState<Record<string, string>>({});
    const [baseTheme, setBaseTheme] = useState(currentTheme.id);
    const [activeGroup, setActiveGroup] = useState('Core');
    const [customName, setCustomName] = useState('');
    const [copied, setCopied] = useState(false);
    const [savedCustoms, setSavedCustoms] = useState<{ name: string; base: string; overrides: Record<string, string> }[]>([]);

    // Load saved custom themes from localStorage
    useEffect(() => {
        try {
            const raw = localStorage.getItem('clipnova-custom-themes');
            if (raw) setSavedCustoms(JSON.parse(raw));
        } catch { /* */ }
    }, []);

    // Read current computed values on theme change
    const readCurrentValues = useCallback(() => {
        const vals: Record<string, string> = {};
        for (const v of EDITABLE_VARS) {
            vals[v.key] = colorToHex(getComputedVar(v.key));
        }
        setOverrides(vals);
    }, []);

    useEffect(() => {
        // Small delay to let CSS apply
        const timer = setTimeout(readCurrentValues, 50);
        return () => clearTimeout(timer);
    }, [baseTheme, readCurrentValues]);

    const handleBaseChange = (id: string) => {
        setBaseTheme(id);
        setTheme(id);
    };

    const handleColorChange = (key: string, value: string) => {
        setOverrides(prev => ({ ...prev, [key]: value }));
        document.documentElement.style.setProperty(key, value);
    };

    const handleReset = () => {
        // Remove all inline overrides
        for (const v of EDITABLE_VARS) {
            document.documentElement.style.removeProperty(v.key);
        }
        setTheme(baseTheme);
        setTimeout(readCurrentValues, 50);
    };

    const handleSave = () => {
        if (!customName.trim()) return;
        const entry = { name: customName, base: baseTheme, overrides: { ...overrides } };
        const updated = [...savedCustoms.filter(c => c.name !== customName), entry];
        setSavedCustoms(updated);
        localStorage.setItem('clipnova-custom-themes', JSON.stringify(updated));
        setCustomName('');
    };

    const handleLoadCustom = (custom: { name: string; base: string; overrides: Record<string, string> }) => {
        setBaseTheme(custom.base);
        setTheme(custom.base);
        setTimeout(() => {
            setOverrides(custom.overrides);
            for (const [key, val] of Object.entries(custom.overrides)) {
                document.documentElement.style.setProperty(key, val);
            }
        }, 50);
    };

    const handleDeleteCustom = (name: string) => {
        const updated = savedCustoms.filter(c => c.name !== name);
        setSavedCustoms(updated);
        localStorage.setItem('clipnova-custom-themes', JSON.stringify(updated));
    };

    const handleExportCSS = () => {
        const lines = [`:root[data-theme="custom-${customName || 'untitled'}"] {`];
        for (const [key, val] of Object.entries(overrides)) {
            lines.push(`    ${key}: ${val};`);
        }
        lines.push('}');
        const css = lines.join('\n');
        navigator.clipboard.writeText(css);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const groupVars = EDITABLE_VARS.filter(v => v.group === activeGroup);

    return (
        <div className="theme-studio">
            <div className="theme-studio__header">
                <Palette size={20} />
                <h2>{t('themeStudio.title')}</h2>
            </div>

            <div className="theme-studio__layout">
                {/* Left: Controls */}
                <div className="theme-studio__controls">
                    {/* Base theme picker */}
                    <div className="theme-studio__section">
                        <h3>{t('themeStudio.baseTheme')}</h3>
                        <div className="theme-studio__base-grid">
                            {themes.map(th => (
                                <button
                                    key={th.id}
                                    className={`theme-studio__base-btn${baseTheme === th.id ? ' active' : ''}`}
                                    onClick={() => handleBaseChange(th.id)}
                                    title={th.name}
                                >
                                    <div className="theme-studio__base-swatch">
                                        {th.previewColors.map((c, i) => (
                                            <span key={i} style={{ background: c }} />
                                        ))}
                                    </div>
                                    <span className="theme-studio__base-name">{th.name}</span>
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Color groups */}
                    <div className="theme-studio__section">
                        <h3>{t('themeStudio.colors')}</h3>
                        <div className="theme-studio__group-tabs">
                            {GROUPS.map(g => (
                                <button
                                    key={g}
                                    className={activeGroup === g ? 'active' : ''}
                                    onClick={() => setActiveGroup(g)}
                                >
                                    {g}
                                </button>
                            ))}
                        </div>

                        <div className="theme-studio__vars">
                            <AnimatePresence mode="wait">
                                <motion.div
                                    key={activeGroup}
                                    initial={{ opacity: 0, y: 5 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: -5 }}
                                    className="theme-studio__vars-list"
                                >
                                    {groupVars.map(v => (
                                        <div key={v.key} className="theme-studio__var-row">
                                            <label>{v.label}</label>
                                            <div className="theme-studio__color-input">
                                                <input
                                                    type="color"
                                                    value={overrides[v.key] || '#000000'}
                                                    onChange={e => handleColorChange(v.key, e.target.value)}
                                                />
                                                <input
                                                    type="text"
                                                    value={overrides[v.key] || ''}
                                                    onChange={e => handleColorChange(v.key, e.target.value)}
                                                    spellCheck={false}
                                                />
                                            </div>
                                        </div>
                                    ))}
                                </motion.div>
                            </AnimatePresence>
                        </div>
                    </div>

                    {/* Actions */}
                    <div className="theme-studio__section theme-studio__actions">
                        <div className="theme-studio__save-row">
                            <input
                                placeholder={t('themeStudio.themeName')}
                                value={customName}
                                onChange={e => setCustomName(e.target.value)}
                            />
                            <button onClick={handleSave} disabled={!customName.trim()}>
                                <Save size={12} /> {t('themeStudio.save')}
                            </button>
                        </div>
                        <div className="theme-studio__action-btns">
                            <button onClick={handleReset}>
                                <RotateCcw size={12} /> {t('themeStudio.reset')}
                            </button>
                            <button onClick={handleExportCSS}>
                                {copied ? <Check size={12} /> : <Copy size={12} />}
                                {copied ? t('themeStudio.copied') : t('themeStudio.exportCSS')}
                            </button>
                        </div>
                    </div>

                    {/* Saved customs */}
                    {savedCustoms.length > 0 && (
                        <div className="theme-studio__section">
                            <h3>{t('themeStudio.savedThemes')}</h3>
                            <div className="theme-studio__saved-list">
                                {savedCustoms.map(c => (
                                    <div key={c.name} className="theme-studio__saved-item">
                                        <span>{c.name}</span>
                                        <div>
                                            <button onClick={() => handleLoadCustom(c)} title="Load">
                                                <Upload size={11} />
                                            </button>
                                            <button onClick={() => handleDeleteCustom(c.name)} title="Delete">
                                                &times;
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                {/* Right: Live Preview */}
                <div className="theme-studio__preview">
                    <div className="theme-studio__preview-header">
                        <Eye size={14} />
                        <span>{t('themeStudio.preview')}</span>
                    </div>
                    <div className="theme-studio__preview-card">
                        <div className="tsp-mock-sidebar">
                            <div className="tsp-mock-logo" />
                            <div className="tsp-mock-nav"><span /><span /><span /><span /></div>
                        </div>
                        <div className="tsp-mock-main">
                            <div className="tsp-mock-topbar">
                                <span className="tsp-mock-search" />
                                <span className="tsp-mock-avatar" />
                            </div>
                            <div className="tsp-mock-clips">
                                <div className="tsp-mock-clip">
                                    <span className="tsp-mock-badge" style={{ background: 'var(--badge-text)' }} />
                                    <div className="tsp-mock-clip-lines"><span /><span /><span /></div>
                                </div>
                                <div className="tsp-mock-clip">
                                    <span className="tsp-mock-badge" style={{ background: 'var(--badge-code)' }} />
                                    <div className="tsp-mock-clip-lines"><span /><span /></div>
                                </div>
                                <div className="tsp-mock-clip tsp-mock-clip--active">
                                    <span className="tsp-mock-badge" style={{ background: 'var(--badge-link)' }} />
                                    <div className="tsp-mock-clip-lines"><span /><span /><span /><span /></div>
                                </div>
                            </div>
                            <div className="tsp-mock-btn">{t('themeStudio.sampleButton')}</div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
