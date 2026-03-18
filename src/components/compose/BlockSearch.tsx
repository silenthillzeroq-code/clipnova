// BlockSearch.tsx — Ctrl+F search overlay AND Ctrl+H Find & Replace for blocks
import { useState, useEffect, useCallback, useRef } from 'react';
import { IconSearch, IconClose, IconChevronUp, IconChevronDown, IconReplace, IconReplaceAll } from '../common/BrutalIcons';
import { useComposeStore } from '../../store/composeStore';
import { useTranslation } from 'react-i18next';
import './BlockSearch.css';

interface BlockSearchProps {
  onClose: () => void;
  replaceMode?: boolean;
}

export function BlockSearch({ onClose, replaceMode: initialReplace }: BlockSearchProps) {
  const { t } = useTranslation();
  const blocks = useComposeStore((s) => s.blocks);
  const selectBlock = useComposeStore((s) => s.selectBlock);
  const updateBlock = useComposeStore((s) => s.updateBlock);
  const setPanOffset = useComposeStore((s) => s.setPanOffset);
  const zoom = useComposeStore((s) => s.zoom);

  const [query, setQuery] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [showReplace, setShowReplace] = useState(initialReplace || false);
  const [matchIndex, setMatchIndex] = useState(0);
  const [caseSensitive, setCaseSensitive] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const replaceRef = useRef<HTMLInputElement>(null);

  // Filter blocks matching query
  const matches = query.trim()
    ? blocks.filter((b) => {
        const content = b.content || '';
        return caseSensitive
          ? content.includes(query)
          : content.toLowerCase().includes(query.toLowerCase());
      })
    : [];

  // Focus input on mount
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Navigate to current match
  useEffect(() => {
    if (matches.length === 0) return;
    const idx = Math.min(matchIndex, matches.length - 1);
    const block = matches[idx];
    if (!block) return;
    selectBlock(block.id);
    // Pan to center the block
    setPanOffset({
      x: -block.x * zoom + 400,
      y: -block.y * zoom + 250,
    });
  }, [matchIndex, matches, selectBlock, setPanOffset, zoom]);

  // Count total occurrences across all matching blocks
  const totalOccurrences = query.trim()
    ? matches.reduce((count, block) => {
        const content = block.content || '';
        const q = caseSensitive ? query : query.toLowerCase();
        const c = caseSensitive ? content : content.toLowerCase();
        let n = 0;
        let idx = 0;
        while ((idx = c.indexOf(q, idx)) !== -1) { n++; idx += q.length; }
        return count + n;
      }, 0)
    : 0;

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
      if (e.key === 'Enter' && !showReplace) {
        if (e.shiftKey) {
          setMatchIndex((p) => (p > 0 ? p - 1 : Math.max(0, matches.length - 1)));
        } else {
          setMatchIndex((p) => (p < matches.length - 1 ? p + 1 : 0));
        }
      }
      // Ctrl+H toggles replace
      if ((e.ctrlKey || e.metaKey) && e.key === 'h') {
        e.preventDefault();
        setShowReplace((p) => !p);
        setTimeout(() => replaceRef.current?.focus(), 50);
      }
    },
    [onClose, matches.length, showReplace],
  );

  // Replace current match
  const handleReplaceCurrent = useCallback(() => {
    if (matches.length === 0 || !query.trim()) return;
    const idx = Math.min(matchIndex, matches.length - 1);
    const block = matches[idx];
    if (!block) return;

    const content = block.content || '';
    let newContent: string;
    if (caseSensitive) {
      // Replace first occurrence
      newContent = content.replace(query, replaceText);
    } else {
      // Case-insensitive: replace first occurrence
      const regex = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      newContent = content.replace(regex, replaceText);
    }

    updateBlock({ ...block, content: newContent });
  }, [matches, matchIndex, query, replaceText, caseSensitive, updateBlock]);

  // Replace all occurrences across all blocks
  const handleReplaceAll = useCallback(() => {
    if (matches.length === 0 || !query.trim()) return;
    const escapedQuery = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const flags = caseSensitive ? 'g' : 'gi';
    const regex = new RegExp(escapedQuery, flags);

    for (const block of matches) {
      const content = block.content || '';
      const newContent = content.replace(regex, replaceText);
      if (newContent !== content) {
        updateBlock({ ...block, content: newContent });
      }
    }
  }, [matches, query, replaceText, caseSensitive, updateBlock]);

  return (
    <div className={`cn-block-search${showReplace ? ' cn-block-search--replace' : ''}`}>
      {/* Search row */}
      <div className="cn-block-search__row">
        <IconSearch size={13} className="cn-block-search__icon" />
        <input
          ref={inputRef}
          className="cn-block-search__input"
          value={query}
          onChange={(e) => { setQuery(e.target.value); setMatchIndex(0); }}
          onKeyDown={handleKeyDown}
          placeholder={`${t('actions.search')}...`}
          spellCheck={false}
        />
        {query && (
          <span className="cn-block-search__count">
            {matches.length > 0
              ? `${matchIndex + 1}/${matches.length} (${totalOccurrences})`
              : '0'}
          </span>
        )}
        <button
          className={`cn-block-search__toggle${caseSensitive ? ' cn-block-search__toggle--active' : ''}`}
          onClick={() => setCaseSensitive((p) => !p)}
          title={t('tooltips.case_sensitive')}
        >
          Aa
        </button>
        <button
          className={`cn-block-search__toggle${showReplace ? ' cn-block-search__toggle--active' : ''}`}
          onClick={() => { setShowReplace((p) => !p); setTimeout(() => replaceRef.current?.focus(), 50); }}
          title={t('tooltips.find_replace')}
        >
          <IconReplace size={12} />
        </button>
        <button className="cn-block-search__nav" onClick={() => setMatchIndex((p) => (p > 0 ? p - 1 : Math.max(0, matches.length - 1)))} title={t('tooltips.previous')}>
          <IconChevronUp size={13} />
        </button>
        <button className="cn-block-search__nav" onClick={() => setMatchIndex((p) => (p < matches.length - 1 ? p + 1 : 0))} title={t('tooltips.next')}>
          <IconChevronDown size={13} />
        </button>
        <button className="cn-block-search__close" onClick={onClose} title={t('tooltips.close_esc')}>
          <IconClose size={13} />
        </button>
      </div>

      {/* Replace row */}
      {showReplace && (
        <div className="cn-block-search__row cn-block-search__row--replace">
          <IconReplace size={13} className="cn-block-search__icon" />
          <input
            ref={replaceRef}
            className="cn-block-search__input"
            value={replaceText}
            onChange={(e) => setReplaceText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'Enter') handleReplaceCurrent();
            }}
            placeholder={t('actions.replace')}
            spellCheck={false}
          />
          <button
            className="cn-block-search__replace-btn"
            onClick={handleReplaceCurrent}
            title={t('tooltips.replace_current')}
            disabled={matches.length === 0}
          >
            REPLACE
          </button>
          <button
            className="cn-block-search__replace-btn cn-block-search__replace-btn--all"
            onClick={handleReplaceAll}
            title={t('tooltips.replace_all')}
            disabled={matches.length === 0}
          >
            <IconReplaceAll size={12} />
            ALL
          </button>
        </div>
      )}
    </div>
  );
}
