// TextEditor.tsx — Plain text editor with FORMAT + SPELL tools
import { useRef, useCallback, useState } from 'react';
import {
  IconSparkles, IconUndo, IconRedo, IconSpellCheck, IconWand,
} from '../common/BrutalIcons';
import { useTranslation } from 'react-i18next';
import { checkText, fixAll, detectLang, type SpellError, type SpellLang } from '../../lib/spellcheck';
import './TextEditor.css';

interface TextEditorProps {
  value: string;
  onChange: (value: string) => void;
  onSave?: () => void;
}

/* ── Auto-format rules ── */
function autoFormat(text: string): string {
  let result = text;
  result = result.replace(/([.,;:!?])([A-Za-zА-Яа-яЁёІіЇїЄєҐґ])/g, '$1 $2');
  result = result.replace(/  +/g, ' ');
  result = result.replace(/([.!?]\s+)([a-zа-яёіїєґ])/g, (_, punct, letter) => punct + letter.toUpperCase());
  if (result.length > 0 && /[a-zа-яёіїєґ]/.test(result[0])) {
    result = result[0].toUpperCase() + result.slice(1);
  }
  result = result.replace(/[ \t]+$/gm, '');
  return result;
}

export function TextEditor({ value, onChange, onSave }: TextEditorProps) {
  const { t } = useTranslation();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [history, setHistory] = useState<string[]>([value]);
  const [historyIdx, setHistoryIdx] = useState(0);

  // Spellcheck state
  const [spellErrors, setSpellErrors] = useState<SpellError[]>([]);
  const [spellLang, setSpellLang] = useState<SpellLang | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [isFixing, setIsFixing] = useState(false);

  const pushHistory = useCallback((newVal: string) => {
    setHistory((prev) => {
      const trimmed = prev.slice(0, historyIdx + 1);
      return [...trimmed, newVal];
    });
    setHistoryIdx((prev) => prev + 1);
  }, [historyIdx]);

  const handleChange = useCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const newVal = e.target.value;
    onChange(newVal);
    pushHistory(newVal);
    if (spellErrors.length > 0) setSpellErrors([]);
  }, [onChange, pushHistory, spellErrors.length]);

  const handleAutoFormat = useCallback(() => {
    const formatted = autoFormat(value);
    onChange(formatted);
    pushHistory(formatted);
  }, [value, onChange, pushHistory]);

  const handleUndo = useCallback(() => {
    if (historyIdx > 0) {
      const idx = historyIdx - 1;
      setHistoryIdx(idx);
      onChange(history[idx]);
    }
  }, [historyIdx, history, onChange]);

  const handleRedo = useCallback(() => {
    if (historyIdx < history.length - 1) {
      const idx = historyIdx + 1;
      setHistoryIdx(idx);
      onChange(history[idx]);
    }
  }, [historyIdx, history, onChange]);

  // Spellcheck
  const handleSpellCheck = useCallback(async () => {
    if (isChecking) return;
    setIsChecking(true);
    try {
      const lang = detectLang(value);
      setSpellLang(lang);
      const errors = await checkText(value, lang);
      setSpellErrors(errors);
    } catch (e) {
      console.error('[TextEditor] spellcheck failed:', e);
    } finally {
      setIsChecking(false);
    }
  }, [value, isChecking]);

  const handleFixAll = useCallback(async () => {
    if (isFixing || !spellLang) return;
    setIsFixing(true);
    try {
      const fixed = await fixAll(value, spellLang);
      onChange(fixed);
      pushHistory(fixed);
      setSpellErrors([]);
    } catch (e) {
      console.error('[TextEditor] fix all failed:', e);
    } finally {
      setIsFixing(false);
    }
  }, [value, spellLang, isFixing, onChange, pushHistory]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey) {
      if (e.key === 's') { e.preventDefault(); onSave?.(); }
      if (e.key === 'z' && !e.shiftKey) { e.preventDefault(); handleUndo(); }
      if (e.key === 'z' && e.shiftKey) { e.preventDefault(); handleRedo(); }
    }
  }, [onSave, handleUndo, handleRedo]);

  return (
    <div className="cn-text-editor">
      <div className="cn-text-editor__toolbar">
        <button className="cn-text-editor__tool-btn" onClick={handleUndo} title={t('tooltips.undo')}>
          <IconUndo size={14} />
        </button>
        <button className="cn-text-editor__tool-btn" onClick={handleRedo} title={t('tooltips.redo')}>
          <IconRedo size={14} />
        </button>

        <span className="cn-text-editor__divider" />

        <button className="cn-text-editor__tool-btn cn-text-editor__tool-btn--format" onClick={handleAutoFormat} title={t('tooltips.auto_format')}>
          <IconSparkles size={14} />
          <span>{t("actions.format", "FORMAT")}</span>
        </button>

        <span className="cn-text-editor__divider" />

        <button
          className={`cn-text-editor__tool-btn${spellErrors.length > 0 ? ' cn-text-editor__tool-btn--has-errors' : ''}`}
          onClick={handleSpellCheck}
          disabled={isChecking}
          title={t('tooltips.spell_check')}
        >
          <IconSpellCheck size={14} />
          <span>{isChecking ? '...' : t('notes.spell_check', 'SPELL')}</span>
          {spellErrors.length > 0 && (
            <span className="cn-text-editor__error-badge">{spellErrors.length}</span>
          )}
        </button>

        {spellErrors.length > 0 && (
          <button
            className="cn-text-editor__tool-btn cn-text-editor__tool-btn--fix"
            onClick={handleFixAll}
            disabled={isFixing}
            title={t('tooltips.fix_spelling')}
          >
            <IconWand size={14} />
            <span>{isFixing ? '...' : t('actions.fix_all', 'FIX ALL')}</span>
          </button>
        )}

        {spellLang && (
          <span className="cn-text-editor__lang-badge">{spellLang.toUpperCase()}</span>
        )}
      </div>

      {spellErrors.length > 0 && (
        <div className="cn-text-editor__spell-bar">
          {spellErrors.slice(0, 10).map((err, i) => (
            <span key={i} className="cn-text-editor__spell-word">
              <span className="cn-text-editor__spell-wrong">{err.word}</span>
              {err.suggestions.length > 0 && (
                <span className="cn-text-editor__spell-suggest"> → {err.suggestions[0]}</span>
              )}
            </span>
          ))}
          {spellErrors.length > 10 && (
            <span className="cn-text-editor__spell-more">+{spellErrors.length - 10} {t('labels.more', 'more')}</span>
          )}
        </div>
      )}

      <textarea
        ref={textareaRef}
        className="cn-text-editor__textarea"
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        spellCheck
      />
    </div>
  );
}
