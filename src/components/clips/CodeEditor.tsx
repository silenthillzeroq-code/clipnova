// CodeEditor.tsx — CodeMirror 6 wrapper for code clip editing
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { EditorView, keymap, lineNumbers, highlightActiveLine, highlightSpecialChars } from '@codemirror/view';
import { Compartment, EditorState } from '@codemirror/state';
import { defaultKeymap, indentWithTab, history, historyKeymap, redo, undo } from '@codemirror/commands';
import { syntaxHighlighting, defaultHighlightStyle, indentOnInput, bracketMatching, foldGutter, foldKeymap } from '@codemirror/language';
import {
  closeSearchPanel,
  highlightSelectionMatches,
  openSearchPanel,
  search,
  searchKeymap,
  searchPanelOpen,
} from '@codemirror/search';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { oneDark } from '@codemirror/theme-one-dark';

// Language support
import { javascript } from '@codemirror/lang-javascript';
import { python } from '@codemirror/lang-python';
import { html } from '@codemirror/lang-html';
import { css } from '@codemirror/lang-css';
import { json } from '@codemirror/lang-json';
import { markdown } from '@codemirror/lang-markdown';
import { cpp } from '@codemirror/lang-cpp';
import { java } from '@codemirror/lang-java';
import { rust } from '@codemirror/lang-rust';
import { sql } from '@codemirror/lang-sql';
import { xml } from '@codemirror/lang-xml';
import { php } from '@codemirror/lang-php';

import { IconRedo, IconSearch, IconUndo, IconWrapText } from '../common/BrutalIcons';
import { formatCodeLanguageLabel } from '../../lib/saveClip';
import './CodeEditor.css';

interface CodeEditorProps {
  value: string;
  language?: string | null;
  onChange: (value: string) => void;
  onSave?: () => void;
  toolbarStatus?: ReactNode;
  allowSearchShortcut?: boolean;
}

const langMap: Record<string, () => unknown> = {
  javascript: () => javascript({ jsx: true, typescript: false }),
  typescript: () => javascript({ jsx: true, typescript: true }),
  jsx: () => javascript({ jsx: true }),
  tsx: () => javascript({ jsx: true, typescript: true }),
  python: python,
  html: html,
  css: css,
  json: json,
  markdown: markdown,
  cpp: cpp,
  'c++': cpp,
  c: cpp,
  java: java,
  rust: rust,
  sql: sql,
  xml: xml,
  php: php,
};

export const SUPPORTED_CODE_LANGUAGES = Object.freeze([
  'javascript',
  'typescript',
  'jsx',
  'tsx',
  'python',
  'html',
  'css',
  'json',
  'markdown',
  'cpp',
  'c',
  'java',
  'rust',
  'sql',
  'xml',
  'php',
] as const);

function getLangExtension(lang?: string | null) {
  if (!lang) return [];
  const key = lang.toLowerCase().trim();
  const factory = langMap[key];
  if (!factory) return [];
  const result = factory();
  return Array.isArray(result) ? result : [result];
}

function stripShortcutSuffix(label: string): string {
  return label.replace(/\s*\([^)]*\)\s*$/u, '').trim();
}

export function CodeEditor({
  value,
  language,
  onChange,
  onSave,
  toolbarStatus,
  allowSearchShortcut = true,
}: CodeEditorProps) {
  const { t, i18n } = useTranslation();
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const wrapCompartmentRef = useRef(new Compartment());
  const onChangeRef = useRef(onChange);
  const onSaveRef = useRef(onSave);
  const [wrapEnabled, setWrapEnabled] = useState(true);
  const [searchPanelVisible, setSearchPanelVisible] = useState(false);
  const codeMirrorLocale = i18n.resolvedLanguage ?? i18n.language;

  const searchPhrases = useMemo(() => ({
    Find: t('tooltips.find_ph', 'Find...'),
    Replace: t('tooltips.replace_ph', 'Replace...'),
    next: stripShortcutSuffix(t('tooltips.next', 'Next')),
    previous: stripShortcutSuffix(t('tooltips.previous', 'Previous')),
    all: t('selection.all', 'ALL'),
    'match case': t('tooltips.case_sensitive', 'Case sensitive'),
    regexp: t('settings.collections.operators.regex', 'regex'),
    'by word': t('status.words', 'WORDS'),
    replace: t('tooltips.replace_current', 'Replace current'),
    'replace all': t('tooltips.replace_all', 'Replace all'),
    close: t('actions.close', 'CLOSE'),
  }), [codeMirrorLocale, t]);

  onChangeRef.current = onChange;
  onSaveRef.current = onSave;

  useEffect(() => {
    if (!containerRef.current) return;

    const saveKeymap = keymap.of([{
      key: 'Mod-s',
      run: () => {
        onSaveRef.current?.();
        return true;
      },
    }]);

    const updateListener = EditorView.updateListener.of((update) => {
      if (update.docChanged) {
        onChangeRef.current(update.state.doc.toString());
      }

      const searchWasOpen = searchPanelOpen(update.startState);
      const searchIsOpen = searchPanelOpen(update.state);
      if (searchWasOpen !== searchIsOpen) {
        setSearchPanelVisible(searchIsOpen);
      }
    });

    const searchToggleKeymap = keymap.of([{
      key: 'Mod-f',
      run: (view) => (searchPanelOpen(view.state) ? closeSearchPanel(view) : openSearchPanel(view)),
      preventDefault: true,
    }]);

    const state = EditorState.create({
      doc: value,
      extensions: [
        EditorState.phrases.of(searchPhrases),
        lineNumbers(),
        highlightActiveLine(),
        highlightSpecialChars(),
        highlightSelectionMatches(),
        bracketMatching(),
        closeBrackets(),
        indentOnInput(),
        foldGutter(),
        history(),
        oneDark,
        search({ top: true }),
        syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
        ...getLangExtension(language),
        keymap.of([
          ...defaultKeymap,
          ...historyKeymap,
          ...searchKeymap,
          ...foldKeymap,
          ...closeBracketsKeymap,
          indentWithTab,
        ]),
        ...(allowSearchShortcut ? [searchToggleKeymap] : []),
        saveKeymap,
        updateListener,
        wrapCompartmentRef.current.of(wrapEnabled ? EditorView.lineWrapping : []),
      ],
    });

    const view = new EditorView({
      state,
      parent: containerRef.current,
    });

    viewRef.current = view;
    setSearchPanelVisible(searchPanelOpen(state));

    return () => {
      view.destroy();
      viewRef.current = null;
      setSearchPanelVisible(false);
    };
    // Recreate on syntax-language or UI-locale change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowSearchShortcut, language, searchPhrases]);

  const lastExternalValue = useRef(value);
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    if (value === lastExternalValue.current) return;
    lastExternalValue.current = value;

    const currentValue = view.state.doc.toString();
    if (value !== currentValue) {
      view.dispatch({
        changes: { from: 0, to: currentValue.length, insert: value },
      });
    }
  }, [value]);

  const handleUndo = () => {
    const view = viewRef.current;
    if (!view) return;
    undo(view);
    view.focus();
  };

  const handleRedo = () => {
    const view = viewRef.current;
    if (!view) return;
    redo(view);
    view.focus();
  };

  const handleSearch = () => {
    const view = viewRef.current;
    if (!view) return;
    if (searchPanelOpen(view.state)) {
      closeSearchPanel(view);
    } else {
      openSearchPanel(view);
    }
    view.focus();
  };

  const handleToggleWrap = () => {
    const view = viewRef.current;
    if (!view) return;
    setWrapEnabled((prev) => {
      const next = !prev;
      view.dispatch({
        effects: wrapCompartmentRef.current.reconfigure(next ? EditorView.lineWrapping : []),
      });
      view.focus();
      return next;
    });
  };

  return (
    <div className="cn-code-editor">
      <div className="cn-code-editor__toolbar">
        <div className="cn-code-editor__tool-group">
          <button className="cn-code-editor__tool-btn" onClick={handleUndo} title={t('tooltips.undo', 'Undo')} type="button">
            <IconUndo size={14} />
          </button>
          <button className="cn-code-editor__tool-btn" onClick={handleRedo} title={t('tooltips.redo', 'Redo')} type="button">
            <IconRedo size={14} />
          </button>
          <button
            className={`cn-code-editor__tool-btn${searchPanelVisible ? ' cn-code-editor__tool-btn--active' : ''}`}
            onClick={handleSearch}
            title={searchPanelVisible
              ? t('actions.close', 'CLOSE')
              : allowSearchShortcut
                ? t('tooltips.find', 'Find (Ctrl+F)')
                : stripShortcutSuffix(t('tooltips.find', 'Find (Ctrl+F)'))}
            type="button"
            aria-pressed={searchPanelVisible}
          >
            <IconSearch size={14} />
          </button>
          <button
            className={`cn-code-editor__tool-btn cn-code-editor__tool-btn--wide${wrapEnabled ? ' cn-code-editor__tool-btn--active' : ''}`}
            onClick={handleToggleWrap}
            title={t('tooltips.toggle_wrap', 'Toggle wrap')}
            type="button"
            aria-pressed={wrapEnabled}
          >
            <IconWrapText size={14} />
            <span className="cn-code-editor__tool-btn-label">
              {t('actions.toggle_word_wrap', 'TOGGLE WORD WRAP')}
            </span>
          </button>
        </div>

        {toolbarStatus ?? (
          <span className="cn-code-editor__lang-badge">
            {formatCodeLanguageLabel(language ?? null)}
          </span>
        )}
      </div>

      <div ref={containerRef} className="cn-code-editor__surface" />
    </div>
  );
}
