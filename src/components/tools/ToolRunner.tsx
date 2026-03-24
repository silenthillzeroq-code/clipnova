// ToolRunner.tsx — Custom per-tool UIs
import { useState, useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import {
  IconCopy, IconTools, IconRefresh, IconPipette, IconSwap,
  IconClipboardPaste,
} from '../common/BrutalIcons';
import type { ToolId } from './ToolSidebar';
import { useClipStore } from '../../store/clipStore';
import './ToolRunner.css';

interface ToolRunnerProps {
  toolId: ToolId | null;
  onResult: (tool: string, value: string) => void;
}

/* ── helper: copy text ─────────────────────── */
function copyText(s: string) { navigator.clipboard.writeText(s); }

/* ── Reusable output row with copy ─────────── */
function OutRow({ label, value }: { label: string; value: string }) {
  const { t } = useTranslation();
  return (
    <div className="cn-tr__out-row">
      <span className="cn-tr__out-label">{label}</span>
      <span className="cn-tr__out-value">{value}</span>
      <button className="cn-tr__copy-btn" onClick={() => copyText(value)} title={t('tooltips.copy')}>
        <IconCopy size={11} />
      </button>
    </div>
  );
}

/* ── FROM CLIP badge + paste button ─────────── */
function ClipPaste({ onPaste }: { onPaste: (text: string) => void }) {
  const { t } = useTranslation();
  const activeClip = useClipStore((s) => s.activeClip);
  if (!activeClip || activeClip.content_type === 'image') return null;
  return (
    <button
      className="cn-tr__clip-paste"
      onClick={() => onPaste(activeClip.content || '')}
      title={t('tooltips.paste_clip')}
    >
      <IconClipboardPaste size={11} />
      <span>{t("tools.from_clip", "FROM CLIP")}</span>
    </button>
  );
}

export function ToolRunner({ toolId, onResult }: ToolRunnerProps) {
  const { t } = useTranslation();

  // ── Shared state ────────────────────────────
  const [input, setInput] = useState('');
  const [output, setOutput] = useState('');

  // Reset on tool change
  useEffect(() => {
    setInput('');
    setOutput('');
  }, [toolId]);

  // ── Run tool via IPC ────────────────────────
  const run = useCallback(
    async (id: string, inp?: string | null) => {
      try {
        const result = await invoke<string>('run_quick_tool', {
          toolId: id,
          input: inp ?? null,
        });
        setOutput(result);
        onResult(id, result);
        return result;
      } catch (error) {
        const err = String(error);
        setOutput(err);
        return err;
      }
    },
    [onResult],
  );

  // ── Empty state ─────────────────────────────
  if (!toolId) {
    return (
      <div className="cn-tools-runner">
        <div className="cn-tools-runner__empty">
          <IconTools size={24} />
          <span>{t('tools_ui.select_tool')}</span>
          <span>{t('tools_ui.select_hint')}</span>
        </div>
      </div>
    );
  }

  /* ═══════════════════════════════════════════
     UUID
  ═══════════════════════════════════════════ */
  if (toolId === 'uuid') {
    return <UuidTool run={run} />;
  }

  /* ═══════════════════════════════════════════
     PASSWORD
  ═══════════════════════════════════════════ */
  if (toolId === 'password') {
    return <PasswordTool run={run} />;
  }

  /* ═══════════════════════════════════════════
     COLOR
  ═══════════════════════════════════════════ */
  if (toolId === 'color') {
    return <ColorTool run={run} />;
  }

  /* ═══════════════════════════════════════════
     LOREM
  ═══════════════════════════════════════════ */
  if (toolId === 'lorem') {
    return <LoremTool run={run} />;
  }

  /* ═══════════════════════════════════════════
     All other tools — enhanced generic with clip paste
  ═══════════════════════════════════════════ */
  const NO_INPUT: ToolId[] = ['date'];
  const needsInput = !NO_INPUT.includes(toolId);
  const isAutoRun = ['calc', 'counter', 'case', 'hash', 'translit'].includes(toolId);

  const handleInputChange = (val: string) => {
    setInput(val);
    if (isAutoRun && val.trim()) {
      run(toolId, val);
    }
  };

  return (
    <div className="cn-tools-runner">
      <div className="cn-tools-runner__header">
        <span className="cn-tools-runner__title">{t(`tools.${toolId}`)}</span>
        <div className="cn-tools-runner__spacer" />
        <ClipPaste onPaste={(text) => { setInput(text); if (isAutoRun) run(toolId, text); }} />
        <button className="cn-tr__btn cn-tr__btn--primary" onClick={() => run(toolId, needsInput ? input : null)}>
          <IconRefresh size={12} />
          <span>{needsInput ? t('tools_ui.run', 'RUN') : t('actions.generate', 'GENERATE')}</span>
        </button>
      </div>

      <div className="cn-tools-runner__body">
        {needsInput && (
          <textarea
            className="cn-tr__input"
            value={input}
            onChange={(e) => handleInputChange(e.target.value)}
            placeholder={getPlaceholder(toolId, t)}
          />
        )}
        {output && (
          <div className="cn-tr__output-area">
            <div className="cn-tr__output-header">
              <span>{t("tools.output", "OUTPUT")}</span>
              <button className="cn-tr__copy-btn" onClick={() => copyText(output)} title={t('tooltips.copy_all')}>
                <IconCopy size={11} />
              </button>
            </div>
            <div className="cn-tr__output">{output}</div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════
   UUID TOOL — count selector, format toggle
═══════════════════════════════════════════════ */
function UuidTool({ run }: { run: (id: string, inp?: string | null) => Promise<string> }) {
  const { t } = useTranslation();
  const [count, setCount] = useState(1);
  const [dashes, setDashes] = useState(true);
  const [results, setResults] = useState<string[]>([]);

  const generate = useCallback(async () => {
    const uuids: string[] = [];
    for (let i = 0; i < count; i++) {
      const r = await run('uuid', null);
      uuids.push(dashes ? r : r.replace(/-/g, ''));
    }
    setResults(uuids);
  }, [count, dashes, run]);

  return (
    <div className="cn-tools-runner">
      <div className="cn-tools-runner__header">
        <span className="cn-tools-runner__title">{t("tools.uuid", "UUID")}</span>
        <div className="cn-tools-runner__spacer" />
      </div>
      <div className="cn-tools-runner__body">
        <div className="cn-tr__controls">
          <div className="cn-tr__control-row">
            <span className="cn-tr__control-label">{t("tools.count", "COUNT")}</span>
            <input
              type="range" min={1} max={10} value={count}
              onChange={(e) => setCount(Number(e.target.value))}
              className="cn-tr__slider"
            />
            <span className="cn-tr__control-value">{count}</span>
          </div>
          <div className="cn-tr__control-row">
            <span className="cn-tr__control-label">{t("tools.dashes", "DASHES")}</span>
            <button
              className={`cn-tr__toggle${dashes ? ' cn-tr__toggle--on' : ''}`}
              onClick={() => setDashes(!dashes)}
            >
              {dashes ? t('common.on', 'ON') : t('common.off', 'OFF')}
            </button>
          </div>
          <button className="cn-tr__btn cn-tr__btn--primary cn-tr__btn--wide" onClick={generate}>
            <IconRefresh size={12} />
            <span>{t("actions.generate", "GENERATE")}</span>
          </button>
        </div>
        {results.length > 0 && (
          <div className="cn-tr__results">
            {results.map((r, i) => <OutRow key={i} label={`#${i + 1}`} value={r} />)}
            {results.length > 1 && (
              <button className="cn-tr__copy-all" onClick={() => copyText(results.join('\n'))}>
                <IconCopy size={11} /><span>{t("actions.copy_all", "COPY ALL")}</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════
   PASSWORD TOOL — length slider, char toggles, strength
═══════════════════════════════════════════════ */
function PasswordTool({ run }: { run: (id: string, inp?: string | null) => Promise<string> }) {
  const { t } = useTranslation();
  const [length, setLength] = useState(16);
  const [result, setResult] = useState('');

  const generate = useCallback(async () => {
    const r = await run('password', String(length));
    setResult(r);
  }, [length, run]);

  const strength = length < 8
    ? t('tools.strength_levels.weak', 'WEAK')
    : length < 12
      ? t('tools.strength_levels.fair', 'FAIR')
      : length < 20
        ? t('tools.strength_levels.strong', 'STRONG')
        : t('tools.strength_levels.very_strong', 'VERY STRONG');
  const strengthPct = Math.min(100, (length / 32) * 100);
  const strengthColor = length < 8 ? 'var(--text-muted)' : length < 12 ? 'var(--accent-2, orange)' : 'var(--accent-1)';

  return (
    <div className="cn-tools-runner">
      <div className="cn-tools-runner__header">
        <span className="cn-tools-runner__title">{t("tools.password", "PASSWORD")}</span>
        <div className="cn-tools-runner__spacer" />
      </div>
      <div className="cn-tools-runner__body">
        <div className="cn-tr__controls">
          <div className="cn-tr__control-row">
            <span className="cn-tr__control-label">{t("tools.length", "LENGTH")}</span>
            <input
              type="range" min={4} max={64} value={length}
              onChange={(e) => setLength(Number(e.target.value))}
              className="cn-tr__slider"
            />
            <span className="cn-tr__control-value">{length}</span>
          </div>
          {/* Strength meter */}
          <div className="cn-tr__control-row">
            <span className="cn-tr__control-label">{t("tools.strength", "STRENGTH")}</span>
            <div className="cn-tr__strength-bar">
              <div className="cn-tr__strength-fill" style={{ width: `${strengthPct}%`, background: strengthColor }} />
            </div>
            <span className="cn-tr__control-value" style={{ color: strengthColor }}>{strength}</span>
          </div>
          <button className="cn-tr__btn cn-tr__btn--primary cn-tr__btn--wide" onClick={generate}>
            <IconRefresh size={12} />
            <span>{t("actions.generate", "GENERATE")}</span>
          </button>
        </div>
        {result && (
          <div className="cn-tr__results">
            <OutRow label={t('tools.password', 'PASSWORD')} value={result} />
          </div>
        )}
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════
   COLOR TOOL — swatch, HEX/RGB/HSL, eyedropper, palette
═══════════════════════════════════════════════ */
function ColorTool({ run }: { run: (id: string, inp?: string | null) => Promise<string> }) {
  const { t } = useTranslation();
  const [hex, setHex] = useState('#ff5733');
  const [output, setOutput] = useState('');
  const [palette, setPalette] = useState<string[]>([]);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  const convert = useCallback(async (color: string) => {
    const r = await run('color', color);
    setOutput(r);
    // extract hex from output
    const hexMatch = r.match(/HEX:\s*(#[0-9a-fA-F]{6})/);
    if (hexMatch) {
      setHex(hexMatch[1]);
      setPalette((prev) => {
        const next = [hexMatch[1], ...prev.filter((c) => c !== hexMatch[1])];
        return next.slice(0, 12);
      });
    }
  }, [run]);

  const handleHexChange = (val: string) => {
    setHex(val);
    clearTimeout(debounceRef.current);
    if (/^#[0-9a-fA-F]{3,6}$/.test(val)) {
      debounceRef.current = setTimeout(() => convert(val), 200);
    }
  };

  const handlePick = useCallback(async () => {
    try {
      // Use Web EyeDropper API (Chromium — shows magnification loupe)
      if ('EyeDropper' in window) {
        const dropper = new (window as any).EyeDropper();
        const result = await dropper.open();
        if (result?.sRGBHex) {
          setHex(result.sRGBHex);
          convert(result.sRGBHex);
          return;
        }
      }
      // Fallback: Tauri IPC
      const color = await invoke<string>('pick_screen_color');
      const hexMatch = color.match(/#[0-9a-fA-F]{6}/);
      if (hexMatch) {
        setHex(hexMatch[0]);
        convert(hexMatch[0]);
      } else {
        setOutput(color);
      }
    } catch (e) {
      // User cancelled or API error — ignore
      if (String(e).includes('abort') || String(e).includes('cancel')) return;
      setOutput(String(e));
    }
  }, [convert]);

  // Parse output lines
  const lines = output.split('\n').filter(Boolean);

  return (
    <div className="cn-tools-runner">
      <div className="cn-tools-runner__header">
        <span className="cn-tools-runner__title">{t("tools.color", "COLOR")}</span>
        <div className="cn-tools-runner__spacer" />
        <button className="cn-tr__btn" onClick={handlePick} title={t('tooltips.pick_color')}>
          <IconPipette size={12} />
          <span>{t("actions.pick", "PICK")}</span>
        </button>
      </div>
      <div className="cn-tools-runner__body">
        <div className="cn-tr__controls">
          {/* Color swatch */}
          <div className="cn-tr__color-row">
            <div className="cn-tr__color-swatch" style={{ background: hex }} />
            <input
              className="cn-tr__color-hex-input"
              value={hex}
              onChange={(e) => handleHexChange(e.target.value)}
              placeholder="#ff5733"
            />
            <button className="cn-tr__btn cn-tr__btn--primary" onClick={() => convert(hex)}>
              <IconSwap size={12} />
            </button>
          </div>

          {/* Palette history */}
          {palette.length > 0 && (
            <div className="cn-tr__color-palette">
              {palette.map((c, i) => (
                <button
                  key={i}
                  className="cn-tr__color-palette-item"
                  style={{ background: c }}
                  onClick={() => { setHex(c); convert(c); }}
                  title={c}
                />
              ))}
            </div>
          )}
        </div>

        {/* Results */}
        {lines.length > 0 && (
          <div className="cn-tr__results">
            {lines.map((line, i) => {
              const [label, ...rest] = line.split(':');
              const value = rest.join(':').trim();
              return <OutRow key={i} label={label.trim()} value={value} />;
            })}
          </div>
        )}
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════
   LOREM TOOL — type selector, count slider
═══════════════════════════════════════════════ */
function LoremTool({ run }: { run: (id: string, inp?: string | null) => Promise<string> }) {
  const { t, i18n } = useTranslation();
  const [mode, setMode] = useState<'paragraphs' | 'sentences' | 'words'>('paragraphs');
  const [count, setCount] = useState(3);
  const [result, setResult] = useState('');

  const maxCount = mode === 'words' ? 100 : mode === 'sentences' ? 20 : 10;
  const minCount = mode === 'words' ? 5 : 1;

  const generate = useCallback(async () => {
    const lang = (i18n.language || 'en').split('-')[0];
    const r = await run('lorem', `${count}:${mode}:${lang}`);
    setResult(r);
  }, [count, mode, run, i18n.language]);

  // Adjust count when mode changes
  useEffect(() => {
    if (mode === 'words' && count < 5) setCount(10);
    if (mode === 'paragraphs' && count > 10) setCount(3);
    if (mode === 'sentences' && count > 20) setCount(5);
  }, [mode, count]);

  return (
    <div className="cn-tools-runner">
      <div className="cn-tools-runner__header">
        <span className="cn-tools-runner__title">{t('tools.lorem', 'LOREM')}</span>
        <div className="cn-tools-runner__spacer" />
      </div>
      <div className="cn-tools-runner__body">
        <div className="cn-tr__controls">
          {/* Mode selector */}
          <div className="cn-tr__control-row">
            <span className="cn-tr__control-label">{t('tools.lorem_type', 'TYPE')}</span>
            <div className="cn-tr__toggle-group">
              {(['paragraphs', 'sentences', 'words'] as const).map((m) => (
                <button
                  key={m}
                  className={`cn-tr__toggle${mode === m ? ' cn-tr__toggle--on' : ''}`}
                  onClick={() => setMode(m)}
                >
                  {t(`tools.lorem_${m}`, m.toUpperCase())}
                </button>
              ))}
            </div>
          </div>
          {/* Count slider */}
          <div className="cn-tr__control-row">
            <span className="cn-tr__control-label">{t('tools.count', 'COUNT')}</span>
            <input
              type="range" min={minCount} max={maxCount} value={count}
              onChange={(e) => setCount(Number(e.target.value))}
              className="cn-tr__slider"
            />
            <span className="cn-tr__control-value">{count}</span>
          </div>
          <button className="cn-tr__btn cn-tr__btn--primary cn-tr__btn--wide" onClick={generate}>
            <IconRefresh size={12} />
            <span>{t('actions.generate', 'GENERATE')}</span>
          </button>
        </div>
        {result && (
          <div className="cn-tr__output-area">
            <div className="cn-tr__output-header">
              <span>{t('tools.output', 'OUTPUT')}</span>
              <button className="cn-tr__copy-btn" onClick={() => copyText(result)} title={t('tooltips.copy_all')}>
                <IconCopy size={11} />
              </button>
            </div>
            <div className="cn-tr__output">{result}</div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ── Placeholder texts ──────────────────────── */
function getPlaceholder(toolId: ToolId, t: (k: string) => string): string {
  const map: Partial<Record<ToolId, string>> = {
    calc: t('tools.ph_calc'),
    json_fmt: t('tools.ph_json_fmt'),
    hash: t('tools.ph_hash'),
    base64: t('tools.ph_base64'),
    url_encode: t('tools.ph_url_encode'),
    translit: t('tools.ph_translit'),
    case: t('tools.ph_case'),
    counter: t('tools.ph_counter'),
    units: t('tools.ph_units'),
    date_calc: t('tools.ph_date_calc'),
    regex_test: t('tools.ph_regex_test'),
    timestamp: t('tools.ph_timestamp'),
    color: t('tools.ph_color'),
  };
  return map[toolId] || t('tools.ph_default');
}
