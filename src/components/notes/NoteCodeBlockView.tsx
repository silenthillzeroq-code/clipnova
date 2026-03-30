import { useCallback, useEffect, useMemo } from 'react';
import type { ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import CodeBlock from '@tiptap/extension-code-block';
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from '@tiptap/react';

import { CodeEditor, SUPPORTED_CODE_LANGUAGES } from '../clips/CodeEditor';
import { IconCode2 } from '../common/BrutalIcons';
import { formatCodeLanguageLabel } from '../../lib/saveClip';
import { detectCodeLanguage } from '../../lib/syntaxHighlight';
import './NoteCodeBlockView.css';

const NOTE_SAVE_EVENT = 'clipnova:note-save-request';

function normalizeCodeLanguage(language: unknown): string | null {
  if (typeof language !== 'string') {
    return null;
  }

  const normalized = language.trim().toLowerCase();
  return normalized.length > 0 ? normalized : null;
}

function replaceCodeBlockContent(
  props: NodeViewProps,
  nextValue: string,
) {
  const { editor, getPos, node } = props;
  const position = typeof getPos === 'function' ? getPos() : null;
  if (typeof position !== 'number') {
    return;
  }

  const from = position + 1;
  const to = position + node.nodeSize - 1;
  const currentValue = node.textContent;
  if (currentValue === nextValue) {
    return;
  }

  const tr = editor.state.tr.insertText(nextValue, from, to);
  editor.view.dispatch(tr);
}

function NoteCodeBlockView(props: NodeViewProps) {
  const { t } = useTranslation();
  const explicitLanguage = normalizeCodeLanguage(props.node.attrs.language);
  const code = props.node.textContent;
  const detectedLanguage = useMemo(
    () => (explicitLanguage ? null : detectCodeLanguage(code)),
    [code, explicitLanguage],
  );
  const effectiveLanguage = explicitLanguage ?? detectedLanguage;

  const handleChange = useCallback((nextValue: string) => {
    replaceCodeBlockContent(props, nextValue);
  }, [props]);

  const handleLanguageChange = useCallback((event: ChangeEvent<HTMLSelectElement>) => {
    const nextLanguage = event.target.value;
    props.updateAttributes({
      language: nextLanguage === 'auto' ? null : nextLanguage,
    });
  }, [props]);

  const handleSave = useCallback(() => {
    window.dispatchEvent(new Event(NOTE_SAVE_EVENT));
  }, []);

  const autoLanguageLabel = useMemo(() => {
    const resolved = detectedLanguage ?? null;
    return `${t('notes.auto_saved', 'AUTO')} · ${formatCodeLanguageLabel(resolved)}`;
  }, [detectedLanguage, t]);

  const languageOptions = useMemo(() => (
    SUPPORTED_CODE_LANGUAGES.map((language) => ({
      value: language,
      label: formatCodeLanguageLabel(language),
    }))
  ), []);

  useEffect(() => {
    if (explicitLanguage || !detectedLanguage) {
      return;
    }

    if (detectedLanguage === 'mermaid' || detectedLanguage === 'math') {
      props.updateAttributes({ language: detectedLanguage });
    }
  }, [detectedLanguage, explicitLanguage, props]);

  return (
    <NodeViewWrapper
      className={`cn-note-code-block${props.selected ? ' cn-note-code-block--selected' : ''}`}
      data-language={effectiveLanguage ?? 'auto'}
      contentEditable={false}
    >
      <CodeEditor
        value={code}
        language={effectiveLanguage}
        onChange={handleChange}
        onSave={handleSave}
        toolbarStatus={(
          <div className="cn-note-code-block__toolbar-status">
            <span className="cn-note-code-block__badge">
              <IconCode2 size={12} />
              <span>{t('clip_types.code', 'CODE')}</span>
            </span>
            <select
              className="cn-note-code-block__language-select"
              value={explicitLanguage ?? 'auto'}
              onChange={handleLanguageChange}
              title={t('settings.appearance.language', 'LANGUAGE')}
              onClick={(event) => event.stopPropagation()}
              onMouseDown={(event) => event.stopPropagation()}
            >
              <option value="auto">{autoLanguageLabel}</option>
              <option value="plaintext">{formatCodeLanguageLabel('plaintext')}</option>
              {languageOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        )}
      />
    </NodeViewWrapper>
  );
}

export const NotesCodeBlock = CodeBlock.extend({
  addNodeView() {
    return ReactNodeViewRenderer(NoteCodeBlockView);
  },
});

export { NOTE_SAVE_EVENT };
