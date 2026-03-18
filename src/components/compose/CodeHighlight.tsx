import { useEffect, useRef, useMemo, useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import hljs from 'highlight.js/lib/core';

// Register commonly used languages
import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';
import python from 'highlight.js/lib/languages/python';
import css from 'highlight.js/lib/languages/css';
import xml from 'highlight.js/lib/languages/xml';
import json from 'highlight.js/lib/languages/json';
import bash from 'highlight.js/lib/languages/bash';
import sql from 'highlight.js/lib/languages/sql';
import rust from 'highlight.js/lib/languages/rust';
import go from 'highlight.js/lib/languages/go';
import java from 'highlight.js/lib/languages/java';
import csharp from 'highlight.js/lib/languages/csharp';
import cpp from 'highlight.js/lib/languages/cpp';
import ruby from 'highlight.js/lib/languages/ruby';
import php from 'highlight.js/lib/languages/php';
import yaml from 'highlight.js/lib/languages/yaml';
import markdown from 'highlight.js/lib/languages/markdown';
import dockerfile from 'highlight.js/lib/languages/dockerfile';
import ini from 'highlight.js/lib/languages/ini';
import diff from 'highlight.js/lib/languages/diff';
import plaintext from 'highlight.js/lib/languages/plaintext';

hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('python', python);
hljs.registerLanguage('css', css);
hljs.registerLanguage('xml', xml);
hljs.registerLanguage('html', xml);
hljs.registerLanguage('json', json);
hljs.registerLanguage('bash', bash);
hljs.registerLanguage('shell', bash);
hljs.registerLanguage('sql', sql);
hljs.registerLanguage('rust', rust);
hljs.registerLanguage('go', go);
hljs.registerLanguage('java', java);
hljs.registerLanguage('csharp', csharp);
hljs.registerLanguage('cpp', cpp);
hljs.registerLanguage('ruby', ruby);
hljs.registerLanguage('php', php);
hljs.registerLanguage('yaml', yaml);
hljs.registerLanguage('markdown', markdown);
hljs.registerLanguage('dockerfile', dockerfile);
hljs.registerLanguage('ini', ini);
hljs.registerLanguage('diff', diff);
hljs.registerLanguage('plaintext', plaintext);

const SUPPORTED_LANGS = [
  'javascript', 'typescript', 'python', 'css', 'html', 'xml',
  'json', 'bash', 'shell', 'sql', 'rust', 'go', 'java',
  'csharp', 'cpp', 'ruby', 'php', 'yaml', 'markdown',
  'dockerfile', 'ini', 'diff', 'plaintext',
];

interface CodeHighlightProps {
  code: string;
  language?: string;
  showLineNumbers?: boolean;
  wordWrap?: boolean;
  showLanguageSelector?: boolean;
  onLanguageChange?: (lang: string) => void;
  onCopy?: () => void;
}

export function CodeHighlight({
  code,
  language,
  showLineNumbers = true,
  wordWrap = false,
  showLanguageSelector = false,
  onLanguageChange,
  onCopy,
}: CodeHighlightProps) {
  const { t } = useTranslation();
  const codeRef = useRef<HTMLElement>(null);
  const [detectedLang, setDetectedLang] = useState('');
  const [copied, setCopied] = useState(false);

  // Determine language: explicit > auto-detect
  const effectiveLang = useMemo(() => {
    if (language && SUPPORTED_LANGS.includes(language.toLowerCase())) {
      return language.toLowerCase();
    }
    // Auto-detect
    if (code.trim().length > 10) {
      try {
        const result = hljs.highlightAuto(code, SUPPORTED_LANGS);
        return result.language || 'plaintext';
      } catch {
        return 'plaintext';
      }
    }
    return 'plaintext';
  }, [code, language]);

  useEffect(() => {
    setDetectedLang(effectiveLang);
  }, [effectiveLang]);

  // Highlight the code
  const highlighted = useMemo(() => {
    try {
      if (effectiveLang && effectiveLang !== 'plaintext') {
        return hljs.highlight(code || '', { language: effectiveLang, ignoreIllegals: true });
      }
      return hljs.highlightAuto(code || '', SUPPORTED_LANGS);
    } catch {
      return { value: code || '' };
    }
  }, [code, effectiveLang]);

  const lines = (code || '').split('\n');

  const handleCopy = useCallback(() => {
    navigator.clipboard.writeText(code || '').then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
      onCopy?.();
    });
  }, [code, onCopy]);

  return (
    <div className="cn-code-highlight">
      {/* Header bar with language + copy */}
      <div className="cn-code-highlight__header">
        {showLanguageSelector ? (
          <select
            className="cn-code-highlight__lang-select"
            value={detectedLang}
            onChange={(e) => {
              setDetectedLang(e.target.value);
              onLanguageChange?.(e.target.value);
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {SUPPORTED_LANGS.map((l) => (
              <option key={l} value={l}>{l.toUpperCase()}</option>
            ))}
          </select>
        ) : (
          <span className="cn-code-highlight__lang">{detectedLang.toUpperCase()}</span>
        )}

        <button
          className="cn-code-highlight__copy-btn"
          onClick={(e) => { e.stopPropagation(); handleCopy(); }}
          title={t('tooltips.copy_code')}
        >
          {copied ? '✓ COPIED' : 'COPY'}
        </button>
      </div>

      {/* Code area */}
      <div className="cn-code-highlight__body">
        {showLineNumbers && (
          <div className="cn-code-highlight__gutter">
            {lines.map((_, i) => (
              <span key={i} className="cn-code-highlight__line-num">{i + 1}</span>
            ))}
          </div>
        )}
        <pre className={`cn-code-highlight__pre${wordWrap ? ' cn-code-highlight__pre--wrap' : ''}`}>
          <code
            ref={codeRef}
            className={`hljs language-${effectiveLang}`}
            dangerouslySetInnerHTML={{ __html: highlighted.value }}
          />
        </pre>
      </div>
    </div>
  );
}

export { SUPPORTED_LANGS };
