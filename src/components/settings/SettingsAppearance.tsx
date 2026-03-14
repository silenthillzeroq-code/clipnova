import { useState, useEffect, useCallback, useRef } from 'react';
import { Monitor, Palette, Sparkles, Globe, Layers, ChevronDown, Save, RotateCcw, Upload, Download, Trash2, Copy, Check } from 'lucide-react';
import { getThemesByCategory, themes } from '../../styles/themes';
import { useThemeStore } from '../../store/themeStore';
import { useI18n, LOCALES } from '../../i18n';
import type { ThemeCategory } from '../../styles/themes/types';

const categories: { id: ThemeCategory; labelKey: string; icon: React.ReactNode }[] = [
    { id: 'dark', labelKey: 'settings.themeDark', icon: <Monitor size={14} /> },
    { id: 'light', labelKey: 'settings.themeLight', icon: <Palette size={14} /> },
    { id: 'gradient', labelKey: 'settings.themeGradient', icon: <Sparkles size={14} /> },
    { id: 'special', labelKey: 'settings.themeSpecial', icon: <Sparkles size={14} /> },
    { id: 'transparent', labelKey: 'settings.themeTransparent', icon: <Layers size={14} /> },
];

interface ColorVar { key: string; label: string; group: string; }
const EDITABLE_VARS: ColorVar[] = [
    { key: '--bg', label: 'Background', group: 'Core' },
    { key: '--surface', label: 'Surface', group: 'Core' },
    { key: '--border', label: 'Border', group: 'Core' },
    { key: '--text', label: 'Text', group: 'Core' },
    { key: '--text-muted', label: 'Text Muted', group: 'Core' },
    { key: '--accent', label: 'Accent', group: 'Accent' },
    { key: '--accent-hover', label: 'Accent Hover', group: 'Accent' },
    { key: '--accent-text', label: 'Accent Text', group: 'Accent' },
    { key: '--danger', label: 'Danger', group: 'Accent' },
    { key: '--color-primary', label: 'Primary', group: 'Semantic' },
    { key: '--color-secondary', label: 'Secondary', group: 'Semantic' },
    { key: '--color-success', label: 'Success', group: 'Semantic' },
    { key: '--color-warning', label: 'Warning', group: 'Semantic' },
    { key: '--color-danger', label: 'Danger', group: 'Semantic' },
    { key: '--badge-text', label: 'Badge Text', group: 'Badges' },
    { key: '--badge-image', label: 'Badge Image', group: 'Badges' },
    { key: '--badge-link', label: 'Badge Link', group: 'Badges' },
    { key: '--badge-code', label: 'Badge Code', group: 'Badges' },
];
const GROUPS = [...new Set(EDITABLE_VARS.map(v => v.group))];

function colorToHex(color: string): string {
    if (color.startsWith('#') && (color.length === 7 || color.length === 4)) return color;
    const tmp = document.createElement('div');
    tmp.style.color = color;
    document.body.appendChild(tmp);
    const computed = getComputedStyle(tmp).color;
    document.body.removeChild(tmp);
    const m = computed.match(/[\d.]+/g);
    if (m && m.length >= 3) {
        return `#${Math.round(+m[0]).toString(16).padStart(2, '0')}${Math.round(+m[1]).toString(16).padStart(2, '0')}${Math.round(+m[2]).toString(16).padStart(2, '0')}`;
    }
    return '#000000';
}

interface CustomTheme { name: string; base: string; overrides: Record<string, string>; }

export function SettingsAppearance() {
    const { currentTheme, setTheme } = useThemeStore();
    const { t, locale, setLocale } = useI18n();
    const [showStudio, setShowStudio] = useState(false);
    const [overrides, setOverrides] = useState<Record<string, string>>({});
    const [activeGroup, setActiveGroup] = useState('Core');
    const [customName, setCustomName] = useState('');
    const [copied, setCopied] = useState(false);
    const [savedCustoms, setSavedCustoms] = useState<CustomTheme[]>([]);
    const fileInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        try {
            const raw = localStorage.getItem('clipnova-custom-themes');
            if (raw) setSavedCustoms(JSON.parse(raw));
        } catch { /* */ }
    }, []);

    const readCurrentValues = useCallback(() => {
        const vals: Record<string, string> = {};
        for (const v of EDITABLE_VARS) {
            const raw = getComputedStyle(document.documentElement).getPropertyValue(v.key).trim();
            vals[v.key] = raw ? colorToHex(raw) : '#000000';
        }
        setOverrides(vals);
    }, []);

    useEffect(() => {
        if (showStudio) {
            const timer = setTimeout(readCurrentValues, 50);
            return () => clearTimeout(timer);
        }
    }, [showStudio, currentTheme.id, readCurrentValues]);

    const handleColorChange = (key: string, value: string) => {
        setOverrides(prev => ({ ...prev, [key]: value }));
        document.documentElement.style.setProperty(key, value);
    };

    const handleReset = () => {
        for (const v of EDITABLE_VARS) document.documentElement.style.removeProperty(v.key);
        setTheme(currentTheme.id);
        setTimeout(readCurrentValues, 50);
    };

    const handleSaveCustom = () => {
        if (!customName.trim()) return;
        const entry: CustomTheme = { name: customName, base: currentTheme.id, overrides: { ...overrides } };
        const updated = [...savedCustoms.filter(c => c.name !== customName), entry];
        setSavedCustoms(updated);
        localStorage.setItem('clipnova-custom-themes', JSON.stringify(updated));
        setCustomName('');
    };

    const handleLoadCustom = (custom: CustomTheme) => {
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

    // Export .clipnova-theme file
    const handleExportFile = (custom: CustomTheme) => {
        const data = JSON.stringify({ version: 1, ...custom }, null, 2);
        const blob = new Blob([data], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${custom.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.clipnova-theme`;
        a.click();
        URL.revokeObjectURL(url);
    };

    // Import .clipnova-theme file
    const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
            try {
                const data = JSON.parse(reader.result as string);
                if (!data.name || !data.overrides) {
                    alert('Invalid .clipnova-theme file');
                    return;
                }
                const custom: CustomTheme = { name: data.name, base: data.base || 'deep-space', overrides: data.overrides };
                const updated = [...savedCustoms.filter(c => c.name !== custom.name), custom];
                setSavedCustoms(updated);
                localStorage.setItem('clipnova-custom-themes', JSON.stringify(updated));
                handleLoadCustom(custom);
            } catch {
                alert('Failed to parse theme file');
            }
        };
        reader.readAsText(file);
        e.target.value = '';
    };

    const handleCopyCSS = () => {
        const lines = [`:root[data-theme="custom-${customName || 'untitled'}"] {`];
        for (const [key, val] of Object.entries(overrides)) lines.push(`    ${key}: ${val};`);
        lines.push('}');
        navigator.clipboard.writeText(lines.join('\n'));
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const groupVars = EDITABLE_VARS.filter(v => v.group === activeGroup);

    return (
        <>
            {/* Language Selection */}
            <section className="settings-section">
                <h3 className="section-title">
                    <Globe size={14} style={{ marginRight: '6px', opacity: 0.7 }} />
                    {t('settings.language')}
                </h3>
                <div className="settings-language-grid">
                    {LOCALES.map(loc => (
                        <button
                            key={loc.code}
                            className={`settings-language-btn ${locale === loc.code ? 'settings-language-btn--active' : ''}`}
                            onClick={() => setLocale(loc.code)}
                        >
                            <span className="settings-language-btn__name">{loc.name}</span>
                            <span className="settings-language-btn__code">{loc.code.toUpperCase()}</span>
                        </button>
                    ))}
                </div>
            </section>

            {/* Theme Selection */}
            <section className="settings-section">
                <h3 className="section-title">{t('settings.theme')}</h3>
                {categories.map(cat => (
                    <div key={cat.id} className="settings-section__group">
                        <div className="settings-section__label">
                            {cat.icon}
                            <span>{t(cat.labelKey) || cat.id}</span>
                        </div>
                        <div className="settings-theme-grid">
                            {getThemesByCategory(cat.id).map(theme => (
                                <button
                                    key={theme.id}
                                    className={`settings-theme-swatch ${currentTheme.id === theme.id ? 'settings-theme-swatch--active' : ''}`}
                                    onClick={() => setTheme(theme.id)}
                                    title={theme.name}
                                >
                                    <div className="settings-theme-swatch__colors">
                                        <div style={{ backgroundColor: theme.previewColors[0] }} />
                                        <div style={{ backgroundColor: theme.previewColors[1] }} />
                                        <div style={{ backgroundColor: theme.previewColors[2] }} />
                                    </div>
                                    <span className="settings-theme-swatch__name">{theme.name}</span>
                                </button>
                            ))}
                        </div>
                    </div>
                ))}
            </section>

            {/* Theme Studio (collapsible) */}
            <section className="settings-section">
                <h3 className="section-title settings-section__toggle" onClick={() => setShowStudio(!showStudio)}>
                    <Palette size={14} style={{ marginRight: '6px', opacity: 0.7 }} />
                    {t('settings.themeStudio')}
                    <ChevronDown size={12} style={{ marginLeft: 'auto', transform: showStudio ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />
                </h3>

                {showStudio && (
                    <div className="settings-studio">
                        {/* Color groups tabs */}
                        <div className="settings-studio__tabs">
                            {GROUPS.map(g => (
                                <button key={g} className={activeGroup === g ? 'active' : ''} onClick={() => setActiveGroup(g)}>
                                    {g}
                                </button>
                            ))}
                        </div>

                        {/* Color pickers */}
                        <div className="settings-studio__vars">
                            {groupVars.map(v => (
                                <div key={v.key} className="settings-studio__var">
                                    <label>{v.label}</label>
                                    <div className="settings-studio__color-input">
                                        <input type="color" value={overrides[v.key] || '#000000'} onChange={e => handleColorChange(v.key, e.target.value)} />
                                        <input type="text" value={overrides[v.key] || ''} onChange={e => handleColorChange(v.key, e.target.value)} spellCheck={false} />
                                    </div>
                                </div>
                            ))}
                        </div>

                        {/* Save / Actions */}
                        <div className="settings-studio__actions">
                            <div className="settings-studio__save-row">
                                <input placeholder={t('settings.themeStudioName')} value={customName} onChange={e => setCustomName(e.target.value)} />
                                <button onClick={handleSaveCustom} disabled={!customName.trim()}><Save size={11} /> {t('settings.save')}</button>
                            </div>
                            <div className="settings-studio__btns">
                                <button onClick={handleReset}><RotateCcw size={11} /> Reset</button>
                                <button onClick={handleCopyCSS}>{copied ? <Check size={11} /> : <Copy size={11} />} {copied ? 'Copied!' : 'CSS'}</button>
                                <button onClick={() => fileInputRef.current?.click()}><Upload size={11} /> Import</button>
                                <input ref={fileInputRef} type="file" accept=".clipnova-theme,.json" style={{ display: 'none' }} onChange={handleImportFile} />
                            </div>
                        </div>

                        {/* Saved custom themes */}
                        {savedCustoms.length > 0 && (
                            <div className="settings-studio__saved">
                                <span className="settings-studio__saved-title">{t('settings.themeStudioSaved')}</span>
                                {savedCustoms.map(c => (
                                    <div key={c.name} className="settings-studio__saved-item">
                                        <span>{c.name}</span>
                                        <span className="settings-studio__saved-base">({themes.find(th => th.id === c.base)?.name || c.base})</span>
                                        <div className="settings-studio__saved-actions">
                                            <button onClick={() => handleLoadCustom(c)} title="Load"><Upload size={10} /></button>
                                            <button onClick={() => handleExportFile(c)} title="Export .clipnova-theme"><Download size={10} /></button>
                                            <button onClick={() => handleDeleteCustom(c.name)} title="Delete"><Trash2 size={10} /></button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}
            </section>
        </>
    );
}
