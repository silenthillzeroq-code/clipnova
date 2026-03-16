// QuickPaste.tsx — Quick paste popup window
import './QuickPaste.css';
import { useState, useEffect, useRef, useCallback } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { useTranslation } from 'react-i18next';
import {
  Search, X, Wrench, ClipboardList, Pin, Star, Zap, Trash2,
  Hash, Key, Clock, Calculator, LayoutGrid, List,
  Type, FileText, Binary, Link2, Palette, ArrowUpDown,
  Languages, Braces, Regex, Calendar, Image as ImageIcon,
} from 'lucide-react';
import type { Clip, Snippet } from '../../lib/types';

type QpTab = 'recent' | 'pinned' | 'smart' | 'snippets';
type QpMode = 'clips' | 'tools';
type QpView = 'list' | 'grid';

const TOOL_LIST = [
  { id: 'uuid', name: 'UUID', icon: Hash },
  { id: 'password', name: 'PASS', icon: Key },
  { id: 'timestamp', name: 'TIME', icon: Clock },
  { id: 'calc', name: 'CALC', icon: Calculator },
  { id: 'lorem', name: 'LOREM', icon: FileText },
  { id: 'base64', name: 'B64', icon: Binary },
  { id: 'hash', name: 'HASH', icon: Hash },
  { id: 'color', name: 'COLOR', icon: Palette },
  { id: 'case', name: 'CASE', icon: Type },
  { id: 'url_encode', name: 'URL', icon: Link2 },
  { id: 'json_fmt', name: 'JSON', icon: Braces },
  { id: 'units', name: 'UNITS', icon: ArrowUpDown },
  { id: 'translit', name: 'TRLIT', icon: Languages },
  { id: 'date', name: 'DATE', icon: Calendar },
  { id: 'date_calc', name: 'DATE+', icon: Calendar },
  { id: 'regex_test', name: 'REGEX', icon: Regex },
];

const PINNED_TOOLS = ['uuid', 'password', 'timestamp', 'calc'];

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'now';
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  return `${d}d`;
}

function appName(source: string | null): string {
  if (!source) return '';
  return source.replace(/\.exe$/i, '').toUpperCase().slice(0, 8);
}

function clipPreview(clip: Clip): string {
  if (clip.content_type === 'image') return clip.file_name || clip.file_size || 'Image';
  if (clip.content_type === 'file') return clip.file_name || clip.content;
  return clip.content.slice(0, 120).replace(/\n/g, ' ');
}

function badgeLabel(ct: string): string {
  const map: Record<string, string> = {
    text: 'TXT', code: 'CODE', link: 'LINK', image: 'IMG', file: 'FILE',
  };
  return map[ct] || ct.toUpperCase();
}

/** Small component that loads and caches a thumbnail */
function QpThumb({ clipId }: { clipId: string }) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    invoke<string>('get_image_thumbnail', { id: clipId })
      .then(data => { if (!cancelled) setSrc(data); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [clipId]);

  if (!src) return <div className="qp__thumb-placeholder"><ImageIcon size={16} /></div>;
  return <img className="qp__thumb" src={src} alt="" />;
}

export function QuickPaste() {
  const { t } = useTranslation();

  const [mode, setMode] = useState<QpMode>('clips');
  const [view, setView] = useState<QpView>('list');
  const [tab, setTab] = useState<QpTab>('recent');
  const [clips, setClips] = useState<Clip[]>([]);
  const [snippets, setSnippets] = useState<Snippet[]>([]);
  const [search, setSearch] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const [toolFilter, setToolFilter] = useState('');

  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // ── Load data ──────────────────────────────

  const loadClips = useCallback(async () => {
    try {
      let result: Clip[];
      if (tab === 'smart') {
        result = await invoke<Clip[]>('get_clips_predictive', {});
      } else if (search.trim()) {
        result = await invoke<Clip[]>('search_clips', { query: search, limit: 50 });
      } else {
        result = await invoke<Clip[]>('get_clips', { limit: 50 });
      }

      if (tab === 'pinned') result = result.filter(c => c.pinned);

      setClips(result);
      setActiveIdx(0);
    } catch (e) {
      console.error('[QuickPaste] load failed:', e);
    }
  }, [tab, search]);

  const loadSnippets = useCallback(async () => {
    try {
      const result = await invoke<Snippet[]>('list_snippets', {});
      setSnippets(result);
      setActiveIdx(0);
    } catch (e) {
      console.error('[QuickPaste] snippets load failed:', e);
    }
  }, []);

  useEffect(() => {
    if (mode === 'clips') {
      if (tab === 'snippets') loadSnippets();
      else loadClips();
    }
  }, [mode, tab, search, loadClips, loadSnippets]);

  // Listen for open event → refresh and focus search
  // Wrapped in try/catch: quickpaste window may lack event permissions
  useEffect(() => {
    let unlistenFn: (() => void) | null = null;
    listen('quickpaste:open', () => {
      setSearch('');
      setActiveIdx(0);
      setMode('clips');
      setTab('recent');
      loadClips();
      setTimeout(() => searchRef.current?.focus(), 50);
    })
      .then(fn => { unlistenFn = fn; })
      .catch(() => { /* permission denied — fallback below handles it */ });

    return () => { unlistenFn?.(); };
  }, [loadClips]);

  // Listen for clip updates (may fail if no event permission)
  useEffect(() => {
    let u1fn: (() => void) | null = null;
    let u2fn: (() => void) | null = null;

    listen('clip:new', () => { if (tab !== 'snippets') loadClips(); })
      .then(fn => { u1fn = fn; })
      .catch(() => {});
    listen('clip:updated', () => { if (tab !== 'snippets') loadClips(); })
      .then(fn => { u2fn = fn; })
      .catch(() => {});

    return () => { u1fn?.(); u2fn?.(); };
  }, [tab, loadClips]);

  // Fallback: reload clips when window regains visibility (covers cases
  // where event.listen isn't available or the popup was re-shown)
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        loadClips();
        setTimeout(() => searchRef.current?.focus(), 50);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [loadClips]);

  // ── Actions ────────────────────────────────

  const pasteClip = async (clip: Clip) => {
    try {
      await invoke('paste_and_close', {
        content: clip.content,
        contentType: clip.content_type,
      });
    } catch (e) {
      console.error('[QuickPaste] paste failed:', e);
    }
  };

  const pasteSnippet = async (snippet: Snippet) => {
    try {
      const now = new Date();
      const rendered = snippet.content
        .replace(/\{\{date\}\}/g, now.toLocaleDateString())
        .replace(/\{\{time\}\}/g, now.toLocaleTimeString())
        .replace(/\{\{datetime\}\}/g, now.toLocaleString())
        .replace(/\{\{timestamp\}\}/g, String(now.getTime()));

      await invoke('use_snippet', { id: snippet.id, renderedContent: rendered });
      await invoke('paste_and_close', { content: rendered, contentType: 'text' });
    } catch (e) {
      console.error('[QuickPaste] snippet paste failed:', e);
    }
  };

  const deleteClip = async (clip: Clip) => {
    try {
      await invoke('delete_clip', { id: clip.id });
      setClips(prev => prev.filter(c => c.id !== clip.id));
    } catch (e) {
      console.error('[QuickPaste] delete failed:', e);
    }
  };

  const togglePin = async (clip: Clip) => {
    try {
      const updated = await invoke<Clip>('toggle_pin', { id: clip.id });
      setClips(prev => prev.map(c => c.id === clip.id ? updated : c));
    } catch (e) {
      console.error('[QuickPaste] pin failed:', e);
    }
  };

  const toggleFav = async (clip: Clip) => {
    try {
      const updated = await invoke<Clip>('toggle_favorite', { id: clip.id });
      setClips(prev => prev.map(c => c.id === clip.id ? updated : c));
    } catch (e) {
      console.error('[QuickPaste] fav failed:', e);
    }
  };

  const runTool = async (toolId: string) => {
    try {
      const result = await invoke<string>('run_quick_tool', { toolId });
      await invoke('paste_and_close', { content: result, contentType: 'text' });
    } catch (e) {
      console.error('[QuickPaste] tool failed:', e);
    }
  };

  const closePopup = async () => {
    try {
      await invoke('close_quickpaste', {});
    } catch (e) {
      console.error('[QuickPaste] close failed:', e);
    }
  };

  // ── Keyboard ───────────────────────────────

  const currentList = tab === 'snippets' ? snippets : clips;
  const maxIdx = currentList.length - 1;

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); closePopup(); return; }
      if (e.key === '`') { e.preventDefault(); setMode(m => m === 'clips' ? 'tools' : 'clips'); return; }
      if (mode === 'tools') return;

      if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIdx(i => Math.min(i + 1, maxIdx)); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setActiveIdx(i => Math.max(i - 1, 0)); return; }

      // Ctrl+G → toggle grid/list
      if (e.key === 'g' && e.ctrlKey) {
        e.preventDefault();
        setView(v => v === 'list' ? 'grid' : 'list');
        return;
      }

      if (e.key === 'Enter') {
        e.preventDefault();
        if (tab === 'snippets') {
          if (snippets[activeIdx]) pasteSnippet(snippets[activeIdx]);
        } else {
          if (clips[activeIdx]) pasteClip(clips[activeIdx]);
        }
        return;
      }

      if (e.key === 'Delete' && tab !== 'snippets') {
        e.preventDefault();
        if (clips[activeIdx]) deleteClip(clips[activeIdx]);
        return;
      }

      if (e.key >= '1' && e.key <= '9' && !e.ctrlKey && !e.altKey) {
        if (document.activeElement !== searchRef.current || !search) {
          const idx = parseInt(e.key) - 1;
          if (tab === 'snippets') {
            if (snippets[idx]) pasteSnippet(snippets[idx]);
          } else {
            if (clips[idx]) pasteClip(clips[idx]);
          }
        }
      }

      if (e.key === 'Tab') {
        e.preventDefault();
        const tabs: QpTab[] = ['recent', 'pinned', 'smart', 'snippets'];
        const cur = tabs.indexOf(tab);
        setTab(tabs[(cur + 1) % tabs.length]);
      }
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [mode, tab, clips, snippets, activeIdx, maxIdx, search]);

  // Scroll active into view
  useEffect(() => {
    const el = listRef.current?.children[activeIdx] as HTMLElement;
    el?.scrollIntoView({ block: 'nearest' });
  }, [activeIdx]);

  // ── Filter tools ───────────────────────────
  const filteredTools = toolFilter
    ? TOOL_LIST.filter(t =>
        t.name.toLowerCase().includes(toolFilter.toLowerCase()) ||
        t.id.toLowerCase().includes(toolFilter.toLowerCase())
      )
    : TOOL_LIST;

  // ── Render ─────────────────────────────────

  const renderClipRow = (clip: Clip, i: number) => (
    <div
      key={clip.id}
      className={`qp__row ${i === activeIdx ? 'qp__row--active' : ''}`}
      onClick={() => pasteClip(clip)}
      onMouseEnter={() => setActiveIdx(i)}
    >
      <span className="qp__row-num">{i < 9 ? i + 1 : ''}</span>
      {clip.content_type === 'image' ? (
        <span className="qp__row-thumb-wrap">
          <QpThumb clipId={clip.id} />
        </span>
      ) : (
        <span className="qp__row-badge">{badgeLabel(clip.content_type)}</span>
      )}
      <span className="qp__row-content">{clipPreview(clip)}</span>
      <span className="qp__row-meta">
        <span className="qp__row-time">{timeAgo(clip.created_at)}</span>
        <span className="qp__row-source">{appName(clip.source_app)}</span>
      </span>
      <span className="qp__row-actions">
        <button className="qp__row-action" onClick={e => { e.stopPropagation(); togglePin(clip); }} title="Pin">
          <Pin size={12} />
        </button>
        <button className="qp__row-action" onClick={e => { e.stopPropagation(); toggleFav(clip); }} title="Favorite">
          <Star size={12} />
        </button>
        <button className="qp__row-action" onClick={e => { e.stopPropagation(); deleteClip(clip); }} title="Delete">
          <Trash2 size={12} />
        </button>
      </span>
    </div>
  );

  const renderClipCard = (clip: Clip, i: number) => (
    <div
      key={clip.id}
      className={`qp__grid-card ${i === activeIdx ? 'qp__grid-card--active' : ''}`}
      onClick={() => pasteClip(clip)}
      onMouseEnter={() => setActiveIdx(i)}
    >
      {clip.content_type === 'image' ? (
        <div className="qp__grid-card__image">
          <QpThumb clipId={clip.id} />
        </div>
      ) : (
        <div className="qp__grid-card__text">
          <span className="qp__grid-card__badge">{badgeLabel(clip.content_type)}</span>
          <span className="qp__grid-card__content">{clip.content.slice(0, 80)}</span>
        </div>
      )}
      <div className="qp__grid-card__footer">
        <span className="qp__grid-card__num">{i < 9 ? i + 1 : ''}</span>
        <span className="qp__grid-card__time">{timeAgo(clip.created_at)}</span>
      </div>
    </div>
  );

  return (
    <div className="qp">
      {/* Header */}
      <div className="qp__header">
        <div className="qp__header-left">
          <Zap size={14} />
          <span className="qp__title">
            {mode === 'clips' ? t('quickpaste.title', 'QUICK PASTE') : t('quickpaste.tools', 'TOOLS')}
          </span>
          {mode === 'clips' && (
            <span className="qp__count">{clips.length}</span>
          )}
        </div>
        <div className="qp__header-right">
          {/* View toggle (list/grid) — only in clips mode */}
          {mode === 'clips' && tab !== 'snippets' && (
            <button
              className="qp__icon-btn"
              onClick={() => setView(v => v === 'list' ? 'grid' : 'list')}
              title={view === 'list' ? 'Grid view' : 'List view'}
            >
              {view === 'list' ? <LayoutGrid size={14} /> : <List size={14} />}
            </button>
          )}
          <button
            className={`qp__icon-btn ${mode === 'tools' ? 'qp__icon-btn--active' : ''}`}
            onClick={() => setMode(m => m === 'clips' ? 'tools' : 'clips')}
            title={mode === 'clips' ? 'Tools' : 'Clips'}
          >
            {mode === 'clips' ? <Wrench size={14} /> : <ClipboardList size={14} />}
          </button>
          <button className="qp__icon-btn" onClick={closePopup} title="Close">
            <X size={14} />
          </button>
        </div>
      </div>

      {/* Tabs (clips mode only) */}
      {mode === 'clips' && (
        <div className="qp__tabs">
          {(['recent', 'pinned', 'smart', 'snippets'] as QpTab[]).map(t => (
            <button
              key={t}
              className={`qp__tab ${tab === t ? 'qp__tab--active' : ''}`}
              onClick={() => setTab(t)}
            >
              {t === 'recent' && 'RECENT'}
              {t === 'pinned' && 'PINNED'}
              {t === 'smart' && 'SMART'}
              {t === 'snippets' && 'SNIPPETS'}
            </button>
          ))}
        </div>
      )}

      {/* Search */}
      <div className="qp__search-wrap">
        <Search size={14} className="qp__search-icon" />
        <input
          ref={searchRef}
          className="qp-search"
          placeholder={mode === 'tools' ? 'Filter tools...' : 'Search...'}
          value={mode === 'tools' ? toolFilter : search}
          onChange={e => mode === 'tools' ? setToolFilter(e.target.value) : setSearch(e.target.value)}
        />
      </div>

      {/* Content */}
      {mode === 'tools' ? (
        /* ── Tools Grid ── */
        <div className="qp__tools">
          {filteredTools.map(tool => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.id}
                className="qp__tool-card"
                onClick={() => runTool(tool.id)}
                title={`Generate ${tool.name}`}
              >
                <Icon size={18} className="qp__tool-icon" />
                <span className="qp__tool-name">{tool.name}</span>
              </button>
            );
          })}
        </div>
      ) : tab === 'snippets' ? (
        /* ── Snippets List ── */
        <div className="qp__list" ref={listRef}>
          {snippets.length === 0 ? (
            <div className="qp__empty">{t('quickpaste.no_snippets', 'No snippets')}</div>
          ) : snippets.map((s, i) => (
            <div
              key={s.id}
              className={`qp__snippet-row ${i === activeIdx ? 'qp__row--active' : ''}`}
              onClick={() => pasteSnippet(s)}
              onMouseEnter={() => setActiveIdx(i)}
            >
              <span className="qp__row-num">{i < 9 ? i + 1 : ''}</span>
              <span className="qp__snippet-title">{s.title}</span>
              <span className="qp__snippet-cat">{s.category}</span>
              <span className="qp__snippet-preview">{s.content.slice(0, 60)}</span>
            </div>
          ))}
        </div>
      ) : view === 'grid' ? (
        /* ── Grid View ── */
        <div className="qp__grid" ref={listRef}>
          {clips.length === 0 ? (
            <div className="qp__empty">{t('quickpaste.no_clips', 'No clips')}</div>
          ) : clips.map((clip, i) => renderClipCard(clip, i))}
        </div>
      ) : (
        /* ── List View ── */
        <div className="qp__list" ref={listRef}>
          {clips.length === 0 ? (
            <div className="qp__empty">{t('quickpaste.no_clips', 'No clips')}</div>
          ) : clips.map((clip, i) => renderClipRow(clip, i))}
        </div>
      )}

      {/* Footer */}
      <div className="qp__footer">
        <div className="qp__footer-tools">
          {mode === 'clips' && PINNED_TOOLS.map(tid => {
            const tool = TOOL_LIST.find(t => t.id === tid);
            if (!tool) return null;
            const Icon = tool.icon;
            return (
              <button
                key={tid}
                className="qp__footer-tool"
                onClick={() => runTool(tid)}
                title={tool.name}
              >
                <Icon size={12} />
              </button>
            );
          })}
        </div>
        <div className="qp__footer-hints">
          <span className="qp__hint"><kbd>↑↓</kbd> nav</span>
          <span className="qp__hint"><kbd>Enter</kbd> paste</span>
          <span className="qp__hint"><kbd>Del</kbd> remove</span>
          <span className="qp__hint"><kbd>Esc</kbd> close</span>
        </div>
      </div>
    </div>
  );
}
