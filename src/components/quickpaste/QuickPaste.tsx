// QuickPaste.tsx — Quick paste popup window (Phase 1+2 complete)
import './QuickPaste.css';
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { useTranslation } from 'react-i18next';
import {
  IconSearch, IconClose, IconWrench, IconClipboardList, IconPin, IconStar, IconZap, IconDelete,
  IconHash, IconKey, IconClock, IconCalculator, IconLayoutGrid, IconList,
  IconType, IconNotes, IconBinary, IconLink, IconPalette, IconArrowUpDown,
  IconLanguages, IconBraces, IconRegex, IconCalendar, IconImageIcon,
  IconCopy, IconEye, IconEyeOff, IconPlus, IconLight, IconCollection, IconCheck, IconBrain, IconPencil,
} from '../common/BrutalIcons';
import type { Clip, Snippet, TransformInfo } from '../../lib/types';
import { canUseAiTask, getFeatureStatus, navigateToAiSetup, splitTransforms } from '../../lib/aiCapabilities';
import { useAiReadiness } from '../../lib/aiReadiness';
import { localAiModeLabelKey } from '../../lib/localAi';
import { buildHighlightedSnippet } from '../../lib/highlightSnippet';
import { isImagePayloadUsable, resolveClipImageSource } from '../../lib/clipImage';
import VaultTab from './VaultTab';
import { TextEditor } from '../clips/TextEditor';
import { CodeEditor } from '../clips/CodeEditor';
import { ImageEditor } from '../clips/ImageEditor';
import { useAppDialogs } from '../common/AppDialogs';

type QpTab = 'recent' | 'pinned' | 'smart' | 'snippets' | 'vault';
type QpMode = 'clips' | 'tools';
type QpView = 'list' | 'grid';
type ContentFilter = 'all' | 'text' | 'code' | 'link' | 'image' | 'file';
type TransformPanelMode = 'all' | 'ai';

function canInlineEditClip(clip: Clip | null): clip is Clip {
  if (!clip) return false;
  return clip.content_type === 'text'
    || clip.content_type === 'code'
    || clip.content_type === 'link'
    || clip.content_type === 'image';
}

const TOOL_LIST = [
  { id: 'uuid', name: 'UUID', icon: IconHash, needsInput: false },
  { id: 'password', name: 'PASS', icon: IconKey, needsInput: false },
  { id: 'timestamp', name: 'TIME', icon: IconClock, needsInput: false },
  { id: 'calc', name: 'CALC', icon: IconCalculator, needsInput: true },
  { id: 'lorem', name: 'LOREM', icon: IconNotes, needsInput: false },
  { id: 'base64', name: 'B64', icon: IconBinary, needsInput: true },
  { id: 'hash', name: 'HASH', icon: IconHash, needsInput: true },
  { id: 'color', name: 'COLOR', icon: IconPalette, needsInput: false },
  { id: 'case', name: 'CASE', icon: IconType, needsInput: true },
  { id: 'url_encode', name: 'URL', icon: IconLink, needsInput: true },
  { id: 'json_fmt', name: 'JSON', icon: IconBraces, needsInput: true },
  { id: 'units', name: 'UNITS', icon: IconArrowUpDown, needsInput: true },
  { id: 'translit', name: 'TRLIT', icon: IconLanguages, needsInput: true },
  { id: 'date', name: 'DATE', icon: IconCalendar, needsInput: false },
  { id: 'date_calc', name: 'DATE+', icon: IconCalendar, needsInput: true },
  { id: 'regex_test', name: 'REGEX', icon: IconRegex, needsInput: true },
];

const DEFAULT_PINNED_TOOLS = ['uuid', 'password', 'timestamp', 'calc'];
const PINNED_TOOLS_KEY = 'clipnova_qp_pinned_tools';

function loadPinnedTools(): string[] {
  try {
    const stored = localStorage.getItem(PINNED_TOOLS_KEY);
    if (stored) return JSON.parse(stored);
  } catch { }
  return DEFAULT_PINNED_TOOLS;
}

function savePinnedTools(ids: string[]) {
  localStorage.setItem(PINNED_TOOLS_KEY, JSON.stringify(ids));
}

/** Smart tools per content type for context menu */
const SMART_TOOLS: Record<string, { id: string; label: string }[]> = {
  code: [
    { id: 'hash', label: 'HASH' },
    { id: 'base64', label: 'BASE64' },
    { id: 'json_fmt', label: 'JSON FMT' },
    { id: 'case', label: 'CASE' },
  ],
  text: [
    { id: 'case', label: 'CASE' },
    { id: 'translit', label: 'TRANSLIT' },
    { id: 'hash', label: 'HASH' },
    { id: 'base64', label: 'BASE64' },
  ],
  link: [
    { id: 'url_encode', label: 'URL ENCODE' },
    { id: 'base64', label: 'BASE64' },
    { id: 'hash', label: 'HASH' },
  ],
  file: [
    { id: 'hash', label: 'HASH' },
    { id: 'base64', label: 'BASE64' },
  ],
};

const CONTENT_FILTERS: { key: ContentFilter; i18nKey: string }[] = [
  { key: 'all', i18nKey: 'quickpaste.filter.all' },
  { key: 'text', i18nKey: 'quickpaste.filter.text' },
  { key: 'code', i18nKey: 'quickpaste.filter.code' },
  { key: 'link', i18nKey: 'quickpaste.filter.link' },
  { key: 'image', i18nKey: 'quickpaste.filter.image' },
  { key: 'file', i18nKey: 'quickpaste.filter.file' },
];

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

function clipPreview(clip: Clip, isPrivate: boolean, t: (k: string) => string): string {
  if (isPrivate) return t('quickpaste.private_content');
  if (clip.content_type === 'image') return clip.file_name || clip.file_size || 'Image';
  if (clip.content_type === 'file') return clip.file_name || clip.content;
  return clip.content.slice(0, 120).replace(/\n/g, ' ');
}

function badgeLabel(ct: string, tFn: (k: string, d?: string) => string): string {
  const map: Record<string, string> = {
    text: tFn('clip_types.text', 'TXT'), code: tFn('clip_types.code', 'CODE'),
    link: tFn('clip_types.link', 'LINK'), image: tFn('clip_types.image', 'IMG'),
    file: tFn('clip_types.file', 'FILE'),
  };
  return map[ct] || ct.toUpperCase();
}

const BADGE_CLASS: Record<string, string> = {
  text: '', code: 'qp__badge--code', link: 'qp__badge--link',
  image: 'qp__badge--image', file: 'qp__badge--file',
};

/** Small component that loads and caches a thumbnail */
function QpThumb({ clipId }: { clipId: string }) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    invoke<string>('get_image_thumbnail', { id: clipId })
      .then(data => { if (!cancelled) setSrc(data); })
      .catch(() => { });
    return () => { cancelled = true; };
  }, [clipId]);

  if (!src) return <div className="qp__thumb-placeholder"><IconImageIcon size={16} /></div>;
  return <img className="qp__thumb" src={src} alt="" />;
}

export function QuickPaste() {
  const { t } = useTranslation();
  const { showConfirm } = useAppDialogs();

  // ── State ──────────────────────────────────
  const [mode, setMode] = useState<QpMode>('clips');
  const [view, setView] = useState<QpView>('list');
  const [tab, setTab] = useState<QpTab>('recent');
  const [contentFilter, setContentFilter] = useState<ContentFilter>('all');
  const [clips, setClips] = useState<Clip[]>([]);
  const [snippets, setSnippets] = useState<Snippet[]>([]);
  const [search, setSearch] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const [toolFilter, setToolFilter] = useState('');
  /** Highlighted search snippets from FTS5 (clip ID → HTML snippet) */

  // Context menu
  const [ctxClip, setCtxClip] = useState<Clip | null>(null);
  const [ctxPos, setCtxPos] = useState({ x: 0, y: 0 });

  // Preview panel
  const [previewClip, setPreviewClip] = useState<Clip | null>(null);
  const [editorClip, setEditorClip] = useState<Clip | null>(null);
  const [editorContent, setEditorContent] = useState('');
  const [editorDirty, setEditorDirty] = useState(false);
  const [editorImageSrc, setEditorImageSrc] = useState<string | null>(null);
  const [editorHasEditedImage, setEditorHasEditedImage] = useState(false);

  // Transform popup
  const [transformClip, setTransformClip] = useState<Clip | null>(null);
  const [transforms, setTransforms] = useState<TransformInfo[]>([]);
  const [transforming, setTransforming] = useState(false);
  const [transformMode, setTransformMode] = useState<TransformPanelMode>('all');

  // Tool input
  const [toolInputId, setToolInputId] = useState<string | null>(null);
  const [toolInputValue, setToolInputValue] = useState('');

  // Pinned tools
  const [pinnedToolIds, setPinnedToolIds] = useState<string[]>(loadPinnedTools);

  // Help guide
  const [showHelp, setShowHelp] = useState(false);

  // OCR status
  const [ocrStatus, setOcrStatus] = useState<string | null>(null);

  // ── Phase 3: Multi-select ─────────────────
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Collections popup
  const [showCollections, setShowCollections] = useState(false);
  const [collections, setCollections] = useState<{ id: string; name: string; icon: string | null }[]>([]);

  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const editorImageExportRef = useRef<(() => string | null) | null>(null);
  const editorClipRef = useRef<Clip | null>(null);
  const editorDirtyRef = useRef(false);
  const quickPasteAiDetail =
    transformClip !== null
      || editorClip !== null
      || (ctxClip !== null && ctxClip.content_type !== 'image')
      ? 'full'
      : 'basic';
  const { readiness: aiReadiness } = useAiReadiness({ detail: quickPasteAiDetail });
  const groupedTransforms = useMemo(() => splitTransforms(transforms), [transforms]);

  const resetEditorState = useCallback(() => {
    setEditorClip(null);
    setEditorContent('');
    setEditorDirty(false);
    setEditorImageSrc(null);
    setEditorHasEditedImage(false);
    editorImageExportRef.current = null;
  }, []);
  const canUseQuickPasteOcr = canUseAiTask(aiReadiness, 'ocr');

  useEffect(() => {
    editorClipRef.current = editorClip;
    editorDirtyRef.current = editorDirty;
  }, [editorClip, editorDirty]);

  const confirmDiscardEditorChanges = useCallback(async () => {
    if (!editorClip || !editorDirty) {
      return true;
    }

    return showConfirm({
      title: t('image_editor.unsaved_title', 'UNSAVED CHANGES'),
      message: t('image_editor.unsaved_message', 'Discard unsaved editor changes?'),
      confirmLabel: t('image_editor.discard_changes', 'DISCARD'),
      dangerous: true,
    });
  }, [editorClip, editorDirty, showConfirm, t]);

  const closeEditorPanel = useCallback(async () => {
    const confirmed = await confirmDiscardEditorChanges();
    if (!confirmed) {
      return false;
    }

    resetEditorState();
    return true;
  }, [confirmDiscardEditorChanges, resetEditorState]);

  // ── Load data ──────────────────────────────

  const loadClips = useCallback(async () => {
    try {
      let result: Clip[];
      if (tab === 'smart') {
        result = await invoke<Clip[]>('get_clips_predictive', {});
      } else if (search.trim()) {
        try {
          type SR = Clip & { snippet: string | null };
          const highlighted = await invoke<SR[]>('search_clips_highlighted', { query: search, limit: 50 });
          result = highlighted.map(({ snippet: _s, ...clip }) => clip as Clip);
        } catch {
          result = await invoke<Clip[]>('search_clips', { query: search, limit: 50 });
        }
      } else if (contentFilter !== 'all') {
        result = await invoke<Clip[]>('get_clips', { limit: 50, contentType: contentFilter });
      } else {
        result = await invoke<Clip[]>('get_clips', { limit: 50 });
      }

      if (tab === 'pinned') result = result.filter(c => c.pinned);

      // Client-side filter if search + content filter both active
      if (contentFilter !== 'all' && search.trim()) {
        result = result.filter(c => c.content_type === contentFilter);
      }

      setClips(result);
      setActiveIdx(0);
    } catch (e) {
      console.error('[QuickPaste] load failed:', e);
    }
  }, [tab, search, contentFilter]);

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
  }, [mode, tab, search, contentFilter, loadClips, loadSnippets]);

  // Listen for open event
  useEffect(() => {
    let unlistenFn: (() => void) | null = null;
    listen('quickpaste:open', () => {
      const theme = localStorage.getItem('clipnova_theme') || 'dark-default';
      document.documentElement.setAttribute('data-theme', theme);
      setSearch('');
      setActiveIdx(0);
      setMode('clips');
      setTab('recent');
      setContentFilter('all');
      setCtxClip(null);
      setPreviewClip(null);
      resetEditorState();
      setTransformClip(null);
      setTransformMode('all');
      setToolInputId(null);
      setOcrStatus(null);
      setSelectedIds(new Set());
      setShowCollections(false);
      loadClips();
      setTimeout(() => searchRef.current?.focus(), 50);
    })
      .then(fn => { unlistenFn = fn; })
      .catch(() => { });

    const syncTheme = () => {
      if (document.visibilityState === 'visible') {
        const theme = localStorage.getItem('clipnova_theme') || 'dark-default';
        document.documentElement.setAttribute('data-theme', theme);
      }
    };
    document.addEventListener('visibilitychange', syncTheme);
    return () => { unlistenFn?.(); document.removeEventListener('visibilitychange', syncTheme); };
  }, [loadClips, resetEditorState]);

  // Blur-to-close: close QuickPaste when the window loses OS-level focus.
  // DOM 'blur' does NOT fire when clicking outside a Tauri window.
  // Tauri's onFocusChanged wraps native WM_KILLFOCUS which is reliable.
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    import('@tauri-apps/api/window').then(({ getCurrentWindow }) => {
      getCurrentWindow().onFocusChanged(({ payload: focused }) => {
        if (!focused) {
          if (editorClipRef.current && editorDirtyRef.current) {
            return;
          }
          invoke('close_quickpaste').catch(() => {});
        }
      }).then(fn => { unlisten = fn; });
    }).catch(() => {});
    return () => { unlisten?.(); };
  }, []);

  // Listen for clip updates
  useEffect(() => {
    let u1fn: (() => void) | null = null;
    let u2fn: (() => void) | null = null;
    const patchVisibleClip = (updated: Clip) => {
      setClips((prev) => {
        const index = prev.findIndex((clip) => clip.id === updated.id);
        if (index === -1) {
          return prev;
        }
        const next = [...prev];
        next[index] = updated;
        return next;
      });
      setPreviewClip((current) => current?.id === updated.id ? updated : current);
      setEditorClip((current) => current?.id === updated.id ? updated : current);
    };

    const shouldReloadVisibleList = () => (
      tab === 'smart'
      || tab === 'pinned'
      || tab === 'snippets'
      || contentFilter !== 'all'
      || search.trim().length > 0
    );

    listen<Clip>('clip:new', (event) => {
      if (tab === 'snippets') return;
      if (shouldReloadVisibleList()) {
        void loadClips();
        return;
      }

      const incoming = event.payload;
      setClips((prev) => [incoming, ...prev.filter((clip) => clip.id !== incoming.id)].slice(0, 50));
    })
      .then(fn => { u1fn = fn; }).catch(() => { });
    listen<Clip>('clip:updated', (event) => {
      if (tab === 'snippets') return;
      if (shouldReloadVisibleList()) {
        void loadClips();
        return;
      }

      patchVisibleClip(event.payload);
    })
      .then(fn => { u2fn = fn; }).catch(() => { });
    return () => { u1fn?.(); u2fn?.(); };
  }, [contentFilter, loadClips, search, tab]);

  // Visibility reload fallback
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

  // Close context menu on any click
  useEffect(() => {
    if (!ctxClip) return;
    const close = () => setCtxClip(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [ctxClip]);

  useEffect(() => {
    if (!editorClip || editorClip.content_type === 'image') {
      setEditorContent('');
      setEditorDirty(false);
      return;
    }

    setEditorContent(editorClip.content);
    setEditorDirty(false);
  }, [editorClip?.id, editorClip?.content, editorClip?.content_type]);

  useEffect(() => {
    if (!editorClip || editorClip.content_type !== 'image') {
      setEditorImageSrc(null);
      setEditorHasEditedImage(false);
      setEditorDirty(false);
      editorImageExportRef.current = null;
      return;
    }

    let cancelled = false;
    setEditorImageSrc(null);
    setEditorDirty(false);

    (async () => {
      const resolved = await resolveClipImageSource(editorClip.id, 'auto');
      if (cancelled) return;
      setEditorHasEditedImage(resolved.isEdited);
      setEditorImageSrc(resolved.src);
    })();

    return () => { cancelled = true; };
  }, [editorClip?.id, editorClip?.content_type]);

  // ── Actions ────────────────────────────────

  const pasteImageData = useCallback(async (clipId: string, base64Data: string) => {
    if (!isImagePayloadUsable(base64Data)) {
      throw new Error('Image payload is empty or invalid');
    }

    await invoke('copy_image_to_clipboard', { base64Data });
    await invoke('paste_and_close', { content: clipId, contentType: 'image' });
  }, []);

  const pasteClip = async (clip: Clip) => {
    if (editorClip && editorDirty && editorClip.id !== clip.id) {
      const confirmed = await confirmDiscardEditorChanges();
      if (!confirmed) {
        return;
      }
    }

    try {
      if (clip.content_type === 'image') {
        await invoke('copy_clip_to_clipboard', { id: clip.id });
        await invoke('paste_and_close', { content: clip.id, contentType: 'image' });
      } else if (clip.content_type === 'files') {
        try {
          const data = JSON.parse(clip.content);
          const paths = (data.files || []).map((f: { path: string }) => f.path);
          if (paths.length > 0) {
            await invoke('re_copy_files', { paths });
          }
        } catch { /* ignore parse errors */ }
        await invoke('close_quickpaste', {});
      } else {
        await invoke('paste_and_close', { content: clip.content, contentType: clip.content_type });
      }
    } catch (e) {
      console.error('[QuickPaste] paste failed:', e);
    }
  };

  const pastePlainText = async (clip: Clip) => {
    try {
      const plainContent = clip.content_type === 'image'
        ? (clip.file_name || 'image')
        : clip.content;
      await invoke('paste_and_close', { content: plainContent, contentType: 'text' });
    } catch (e) {
      console.error('[QuickPaste] plain paste failed:', e);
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
      if (previewClip?.id === clip.id) setPreviewClip(null);
      if (editorClip?.id === clip.id) {
        resetEditorState();
      }
    } catch (e) {
      console.error('[QuickPaste] delete failed:', e);
    }
  };

  const togglePin = async (clip: Clip) => {
    try {
      const updated = await invoke<Clip>('toggle_pin', { id: clip.id });
      setClips(prev => prev.map(c => c.id === clip.id ? updated : c));
      if (previewClip?.id === clip.id) setPreviewClip(updated);
      if (editorClip?.id === clip.id) setEditorClip(updated);
    } catch (e) {
      console.error('[QuickPaste] pin failed:', e);
    }
  };

  const toggleFav = async (clip: Clip) => {
    try {
      const updated = await invoke<Clip>('toggle_favorite', { id: clip.id });
      setClips(prev => prev.map(c => c.id === clip.id ? updated : c));
      if (previewClip?.id === clip.id) setPreviewClip(updated);
      if (editorClip?.id === clip.id) setEditorClip(updated);
    } catch (e) {
      console.error('[QuickPaste] fav failed:', e);
    }
  };

  const runTool = async (toolId: string, input?: string) => {
    try {
      const result = await invoke<string>('run_quick_tool', { toolId, input: input || undefined });
      await invoke('paste_and_close', { content: result, contentType: 'text' });
    } catch (e) {
      console.error('[QuickPaste] tool failed:', e);
    }
  };

  const closePopup = async () => {
    try { await invoke('close_quickpaste', {}); } catch { }
  };

  const openMainWindow = async (clipId?: string) => {
    try {
      if (clipId) {
        await invoke('focus_main_and_edit_image', { clipId });
      } else {
        await invoke('show_main_window', {});
      }
      await invoke('close_quickpaste', {});
    } catch (e) {
      console.error('[QuickPaste] open main failed:', e);
    }
  };

  const openEditor = async (clip: Clip) => {
    if (!canInlineEditClip(clip)) return;
    if (editorClip?.id === clip.id) return;

    if (editorClip && editorDirty) {
      const confirmed = await confirmDiscardEditorChanges();
      if (!confirmed) {
        return;
      }
    }

    setCtxClip(null);
    setPreviewClip(null);
    setTransformClip(null);
    setTransformMode('all');
    setToolInputId(null);
    setShowCollections(false);
    clearSelection();
    setEditorClip(clip);
  };

  const handleEditorChange = useCallback((value: string) => {
    setEditorContent(value);
    setEditorDirty(true);
  }, []);

  const saveEditorClip = useCallback(async () => {
    if (!editorClip || editorClip.content_type === 'image' || !editorDirty) {
      return;
    }

    try {
      const updated = await invoke<Clip>('update_clip_content', { id: editorClip.id, content: editorContent });
      setEditorClip(updated);
      setPreviewClip((current) => current?.id === updated.id ? updated : current);
      setClips((prev) => prev.map((clip) => clip.id === updated.id ? updated : clip));
      setEditorContent(updated.content);
      setEditorDirty(false);

      if (search.trim() || tab === 'smart') {
        await loadClips();
      }
    } catch (e) {
      console.error('[QuickPaste] save editor failed:', e);
    }
  }, [editorClip, editorContent, editorDirty, loadClips, search, tab]);

  const handleEditorImageSaved = useCallback(async () => {
    if (!editorClip || editorClip.content_type !== 'image') return;

    try {
      const resolved = await resolveClipImageSource(editorClip.id, 'edited');
      setEditorHasEditedImage(resolved.isEdited);
      setEditorImageSrc(resolved.src);
      setEditorDirty(false);
    } catch (e) {
      console.error('[QuickPaste] load edited image failed:', e);
    }
  }, [editorClip]);

  const saveEditorImage = useCallback(async () => {
    if (!editorClip || editorClip.content_type !== 'image') return;

    try {
      const liveImageData = editorImageExportRef.current?.();
      if (!isImagePayloadUsable(liveImageData)) {
        return;
      }

      await invoke('save_edited_image', { clipId: editorClip.id, base64Data: liveImageData });
      await handleEditorImageSaved();
    } catch (e) {
      console.error('[QuickPaste] save editor image failed:', e);
    }
  }, [editorClip, handleEditorImageSaved]);

  const pasteEditorClip = useCallback(async () => {
    if (!editorClip) return;

    try {
      if (editorClip.content_type === 'image') {
        const liveImageData = editorImageExportRef.current?.();
        if (isImagePayloadUsable(liveImageData)) {
          await pasteImageData(editorClip.id, liveImageData);
        } else if (isImagePayloadUsable(editorImageSrc)) {
          await pasteImageData(editorClip.id, editorImageSrc);
        } else {
          await pasteClip(editorClip);
        }
        return;
      }

      await invoke('paste_and_close', { content: editorContent, contentType: editorClip.content_type });
    } catch (e) {
      console.error('[QuickPaste] editor paste failed:', e);
    }
  }, [editorClip, editorContent, editorImageSrc, pasteClip, pasteImageData]);

  const runOcr = async (clip: Clip, provider: 'windows' | 'ai' = 'windows') => {
    if (!canUseQuickPasteOcr) {
      return;
    }
    try {
      setOcrStatus(t('quickpaste.ocr_processing'));
      const text = await invoke<string>('ocr_image', { id: clip.id, provider });
      await invoke('paste_and_close', { content: text, contentType: 'text' });
    } catch (e) {
      console.error('[QuickPaste] OCR failed:', e);
      setOcrStatus(null);
    }
  };

  const openTransform = async (clip: Clip, mode: TransformPanelMode = 'all') => {
    try {
      const list = await invoke<TransformInfo[]>('get_transforms', {
        content: clip.content,
        contentType: clip.content_type,
        privacySensitive: clip.privacy_flag,
      });
      setTransforms(list);
      setTransformMode(mode);
      setTransformClip(clip);
    } catch (e) {
      console.error('[QuickPaste] get transforms failed:', e);
    }
  };

  const applyTransform = async (transformId: string) => {
    if (!transformClip) return;
    if (!canUseAiTask(aiReadiness, 'ai_transforms', { sensitive: transformClip.privacy_flag })) return;
    try {
      setTransforming(true);
      const result = await invoke<string>('apply_transform', {
        content: transformClip.content,
        transformId,
        privacySensitive: transformClip.privacy_flag,
      });
      await invoke('paste_and_close', { content: result, contentType: 'text' });
    } catch (e) {
      console.error('[QuickPaste] transform failed:', e);
      setTransforming(false);
    }
  };

  // ── Multi-select handlers ──────────────────

  const toggleSelect = (clipId: string, e: React.MouseEvent) => {
    // On Windows, QuickPaste often opens from Win+V, so treating `metaKey`
    // as additive selection makes a normal click behave like multi-select.
    // Keep multi-select on the standard desktop modifiers only.
    if (e.ctrlKey) {
      setSelectedIds(prev => {
        const next = new Set(prev);
        if (next.has(clipId)) next.delete(clipId); else next.add(clipId);
        return next;
      });
    } else if (e.shiftKey && clips.length > 0) {
      const clickedIdx = clips.findIndex(c => c.id === clipId);
      const start = Math.min(activeIdx, clickedIdx);
      const end = Math.max(activeIdx, clickedIdx);
      setSelectedIds(new Set(clips.slice(start, end + 1).map(c => c.id)));
    } else {
      // Normal click — clear selection and paste
      setSelectedIds(new Set());
      const clip = clips.find(c => c.id === clipId);
      if (clip) pasteClip(clip);
    }
  };

  const clearSelection = () => setSelectedIds(new Set());
  const selectAll = () => setSelectedIds(new Set(clips.map(c => c.id)));

  const selectedClips = clips.filter(c => selectedIds.has(c.id));

  const mergeSelected = async () => {
    if (selectedClips.length < 2) return;
    try {
      const ids = selectedClips.map(c => c.id);
      const merged = await invoke<Clip>('merge_clips', { clipIds: ids, separator: '\n' });
      clearSelection();
      setCtxClip(null);
      setShowCollections(false);
      setPreviewClip(merged);
      await loadClips();
      const message = t('quickpaste.merge_created');
      setOcrStatus(message);
      setTimeout(() => setOcrStatus((current) => current === message ? null : current), 2000);
    } catch (e) {
      console.error('[QuickPaste] merge failed:', e);
    }
  };

  const deleteSelected = async () => {
    for (const id of selectedIds) {
      try { await invoke('delete_clip', { id }); } catch { }
    }
    setSelectedIds(new Set());
    loadClips();
  };

  const sequentialPaste = async () => {
    if (selectedClips.length === 0) return;
    const combined = selectedClips.map(c => c.content).join('\n');
    try {
      await invoke('paste_and_close', { content: combined, contentType: 'text' });
    } catch (e) {
      console.error('[QuickPaste] sequential paste failed:', e);
    }
  };

  const copySelected = () => {
    const combined = selectedClips.map(c => c.content).join('\n');
    navigator.clipboard.writeText(combined);
    clearSelection();
  };

  const showQuickPasteStatus = useCallback((key: string) => {
    const message = t(key);
    setOcrStatus(message);
    setTimeout(() => setOcrStatus((current) => current === message ? null : current), 2000);
  }, [t]);

  const refreshSnippetsIfVisible = useCallback(async () => {
    if (tab === 'snippets') {
      await loadSnippets();
    }
  }, [loadSnippets, tab]);

  const createSnippetFromClip = async (clip: Clip) => {
    try {
      await invoke<string>('generate_snippet_from_clips', {
        clipIds: [clip.id],
      });
      await refreshSnippetsIfVisible();
      showQuickPasteStatus('quickpaste.snippet_created');
    } catch (e) {
      console.error('[QuickPaste] create snippet failed:', e);
    }
  };

  const createSnippetFromSelected = async () => {
    if (selectedClips.length === 0) return;
    try {
      await invoke<string>('generate_snippet_from_clips', {
        clipIds: selectedClips.map((clip) => clip.id),
      });
      await refreshSnippetsIfVisible();
      showQuickPasteStatus('quickpaste.snippet_created');
      clearSelection();
    } catch (e) {
      console.error('[QuickPaste] create snippet failed:', e);
    }
  };

  // ── Collections quick-add ─────────────────

  const loadCollections = async () => {
    try {
      const list = await invoke<{ id: string; name: string; icon: string | null }[]>('list_collections', {});
      setCollections(list);
    } catch { setCollections([]); }
  };

  const addToCollection = async (collectionId: string) => {
    const ids = selectedIds.size > 0 ? [...selectedIds] : (ctxClip ? [ctxClip.id] : []);
    for (const clipId of ids) {
      try { await invoke('add_clip_to_collection', { collectionId, clipId }); } catch { }
    }
    setShowCollections(false);
    clearSelection();
    setCtxClip(null);
    showQuickPasteStatus('quickpaste.added_to_collection');
  };

  // ── Context Menu ──────────────────────────

  const handleContextMenu = (e: React.MouseEvent, clip: Clip) => {
    e.preventDefault();
    e.stopPropagation();
    setCtxClip(clip);
    setCtxPos({ x: e.clientX, y: e.clientY });
  };

  // ── Keyboard ───────────────────────────────

  const currentList = tab === 'snippets' ? snippets : clips;
  const maxIdx = currentList.length - 1;

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // Close overlays first
      if (e.key === 'Escape') {
        if (transformClip) { setTransformClip(null); return; }
        if (editorClip) {
          e.preventDefault();
          void closeEditorPanel();
          return;
        }
        if (previewClip) { setPreviewClip(null); return; }
        if (ctxClip) { setCtxClip(null); return; }
        if (toolInputId) { setToolInputId(null); return; }
        e.preventDefault(); closePopup(); return;
      }

      if (editorClip) return;

      // Backtick toggles mode
      if (e.key === '`') { e.preventDefault(); setMode(m => m === 'clips' ? 'tools' : 'clips'); return; }

      // Don't process nav keys when overlays are open
      if (transformClip || previewClip || toolInputId) return;
      if (mode === 'tools') return;

      if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIdx(i => Math.min(i + 1, maxIdx)); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setActiveIdx(i => Math.max(i - 1, 0)); return; }

      // Ctrl+G → grid/list
      if (e.key === 'g' && e.ctrlKey) { e.preventDefault(); setView(v => v === 'list' ? 'grid' : 'list'); return; }

      // Space → preview
      if (e.key === ' ' && document.activeElement !== searchRef.current) {
        e.preventDefault();
        if (tab !== 'snippets' && clips[activeIdx]) {
          setPreviewClip(prev => prev?.id === clips[activeIdx].id ? null : clips[activeIdx]);
        }
        return;
      }

      // Enter → paste, Shift+Enter → plain paste
      if (e.key === 'Enter') {
        e.preventDefault();
        if (tab === 'snippets') {
          if (snippets[activeIdx]) pasteSnippet(snippets[activeIdx]);
        } else {
          if (clips[activeIdx]) {
            if (e.shiftKey) pastePlainText(clips[activeIdx]);
            else pasteClip(clips[activeIdx]);
          }
        }
        return;
      }

      // Ctrl+T → transform
      if (e.key === 't' && e.ctrlKey && tab !== 'snippets' && clips[activeIdx]) {
        e.preventDefault();
        openTransform(clips[activeIdx]);
        return;
      }

      // Delete
      if (e.key === 'Delete' && tab !== 'snippets') {
        e.preventDefault();
        if (clips[activeIdx]) deleteClip(clips[activeIdx]);
        return;
      }

      // 1-9 quick paste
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

      // Tab → cycle tabs
      if (e.key === 'Tab') {
        e.preventDefault();
        const tabs: QpTab[] = ['recent', 'pinned', 'smart', 'snippets', 'vault'];
        const cur = tabs.indexOf(tab);
        setTab(tabs[(cur + 1) % tabs.length]);
      }
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [mode, tab, clips, snippets, activeIdx, maxIdx, search, previewClip, editorClip, transformClip, ctxClip, toolInputId, closeEditorPanel]);

  // Scroll active into view
  useEffect(() => {
    const el = listRef.current?.children[activeIdx] as HTMLElement;
    el?.scrollIntoView({ block: 'nearest' });
  }, [activeIdx]);

  // ── Filter tools ───────────────────────────
  const filteredTools = toolFilter
    ? TOOL_LIST.filter(tl =>
      t(`tools.${tl.id}`).toLowerCase().includes(toolFilter.toLowerCase()) ||
      tl.id.toLowerCase().includes(toolFilter.toLowerCase())
    )
    : TOOL_LIST;

  // ── Render helpers ────────────────────────

  const renderClipRow = (clip: Clip, i: number) => {
    const isPrivate = clip.privacy_flag;
    const isSelected = selectedIds.has(clip.id);
    const canEdit = canInlineEditClip(clip);
    const highlightedSnippet = !isPrivate && search.trim()
      ? buildHighlightedSnippet(clip.content, search)
      : null;
    return (
      <div
        key={clip.id}
        className={`qp__row ${i === activeIdx ? 'qp__row--active' : ''} ${isSelected ? 'qp__row--selected' : ''}`}
        onClick={e => {
          setActiveIdx(i);
          toggleSelect(clip.id, e);
        }}
        onContextMenu={e => handleContextMenu(e, clip)}
      >
        <span className="qp__row-num">{i < 9 ? i + 1 : ''}</span>
        {/* Status indicators */}
        <span className="qp__row-status">
          {clip.pinned && <IconPin size={10} className="qp__status-icon" />}
          {clip.favorited && <IconStar size={10} className="qp__status-icon qp__status-icon--fav" />}
          {isPrivate && <IconEyeOff size={10} className="qp__status-icon" />}
        </span>
        {clip.content_type === 'image' ? (
          <span className="qp__row-thumb-wrap">
            <QpThumb clipId={clip.id} />
          </span>
        ) : (
          <span className={`qp__row-badge ${BADGE_CLASS[clip.content_type] || ''}`}>
            {badgeLabel(clip.content_type, t as any)}
          </span>
        )}
        <span className="qp__row-content">
          {highlightedSnippet ? (
            <span>
              {highlightedSnippet.map((part, index) =>
                part.highlighted ? <mark key={index}>{part.text}</mark> : <span key={index}>{part.text}</span>)}
            </span>
          ) : (
            clipPreview(clip, isPrivate, t)
          )}
        </span>
        <span className="qp__row-meta">
          <span className="qp__row-time">{timeAgo(clip.created_at)}</span>
          <span className="qp__row-source">{appName(clip.source_app)}</span>
        </span>
        <span className="qp__row-actions">
          {canEdit && (
              <button className="qp__row-action" onClick={e => { e.stopPropagation(); void openEditor(clip); }} title={t('actions.edit')}>
              <IconPencil size={12} />
            </button>
          )}
          <button className="qp__row-action" onClick={e => { e.stopPropagation(); togglePin(clip); }} title={t('actions.pin')}>
            <IconPin size={12} />
          </button>
          <button className="qp__row-action" onClick={e => { e.stopPropagation(); toggleFav(clip); }} title={t('actions.favorite')}>
            <IconStar size={12} />
          </button>
        </span>
      </div>
    );
  };

  const renderClipCard = (clip: Clip, i: number) => {
    const isPrivate = clip.privacy_flag;
    const isSelected = selectedIds.has(clip.id);
    const canEdit = canInlineEditClip(clip);
    const highlightedSnippet = !isPrivate && search.trim()
      ? buildHighlightedSnippet(clip.content, search, 28)
      : null;
    return (
      <div
        key={clip.id}
        className={`qp__grid-card ${i === activeIdx ? 'qp__grid-card--active' : ''} ${isSelected ? 'qp__grid-card--selected' : ''}`}
        onClick={e => {
          setActiveIdx(i);
          toggleSelect(clip.id, e);
        }}
        onContextMenu={e => handleContextMenu(e, clip)}
      >
        {canEdit && (
          <div className="qp__grid-card__actions">
              <button className="qp__grid-card__action" onClick={e => { e.stopPropagation(); void openEditor(clip); }} title={t('actions.edit')}>
              <IconPencil size={12} />
            </button>
          </div>
        )}
        {clip.content_type === 'image' && !isPrivate ? (
          <div className="qp__grid-card__image">
            <QpThumb clipId={clip.id} />
          </div>
        ) : (
          <div className="qp__grid-card__text">
            <span className={`qp__grid-card__badge ${BADGE_CLASS[clip.content_type] || ''}`}>
              {badgeLabel(clip.content_type, t as any)}
            </span>
            <span className="qp__grid-card__content">
              {isPrivate
                ? t('quickpaste.private_content')
                : highlightedSnippet
                  ? highlightedSnippet.map((part, index) =>
                    part.highlighted ? <mark key={index}>{part.text}</mark> : <span key={index}>{part.text}</span>)
                  : clip.content.slice(0, 80)}
            </span>
          </div>
        )}
        <div className="qp__grid-card__footer">
          <span className="qp__grid-card__icons">
            {clip.pinned && <IconPin size={8} />}
            {clip.favorited && <IconStar size={8} />}
          </span>
          <span className="qp__grid-card__num">{i < 9 ? i + 1 : ''}</span>
          <span className="qp__grid-card__time">{timeAgo(clip.created_at)}</span>
        </div>
      </div>
    );
  };

  // ── Render ─────────────────────────────────

  const panelClip = editorClip ?? previewClip;
  const panelIsEditor = editorClip !== null;
  const previewExpanded = panelIsEditor;

  return (
    <div className={`qp${previewExpanded ? ' qp--editor-focus' : ''}`}>
      {/* Header */}
      <div className="qp__header">
        <div className="qp__header-left">
          <IconZap size={14} />
          <span className="qp__title">
            {mode === 'clips' ? t('quickpaste.title') : t('quickpaste.tools')}
          </span>
          {mode === 'clips' && (
            <span className="qp__count">{clips.length}</span>
          )}
        </div>
        <div className="qp__header-right">
          {mode === 'clips' && tab !== 'snippets' && (
            <button
              className="qp__icon-btn"
              onClick={() => setView(v => v === 'list' ? 'grid' : 'list')}
              title={view === 'list' ? t('quickpaste.grid_view') : t('quickpaste.list_view')}
            >
              {view === 'list' ? <IconLayoutGrid size={14} /> : <IconList size={14} />}
            </button>
          )}
          <button
            className={`qp__icon-btn ${mode === 'tools' ? 'qp__icon-btn--active' : ''}`}
            onClick={() => setMode(m => m === 'clips' ? 'tools' : 'clips')}
            title={mode === 'clips' ? t('quickpaste.tools') : t('quickpaste.title')}
          >
            {mode === 'clips' ? <IconWrench size={14} /> : <IconClipboardList size={14} />}
          </button>
          <button
            className="qp__icon-btn"
            onClick={() => setShowHelp(h => !h)}
            title={t('quickpaste.help_title')}
          >
            <IconLight size={14} />
          </button>
          <button className="qp__icon-btn" onClick={closePopup} title={t('tooltips.close')}>
            <IconClose size={14} />
          </button>
        </div>
      </div>

      {/* Tabs + Content Filter (clips mode only) */}
      {mode === 'clips' && (
        <div className="qp__tabs-bar">
          <div className="qp__tabs">
            {(['recent', 'pinned', 'smart', 'snippets', 'vault'] as QpTab[]).map(tabKey => (
              <button
                key={tabKey}
                className={`qp__tab ${tab === tabKey ? 'qp__tab--active' : ''}`}
                onClick={() => setTab(tabKey)}
              >
                {t(`quickpaste.tabs.${tabKey}`)}
              </button>
            ))}
          </div>
          {tab !== 'snippets' && tab !== 'vault' && (
            <div className="qp__filters">
              {CONTENT_FILTERS.map(f => (
                <button
                  key={f.key}
                  className={`qp__filter ${contentFilter === f.key ? 'qp__filter--active' : ''}`}
                  onClick={() => setContentFilter(f.key)}
                >
                  {t(f.i18nKey)}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Search */}
      <div className="qp__search-wrap">
        <IconSearch size={14} className="qp__search-icon" />
        <input
          ref={searchRef}
          className="qp-search"
          placeholder={mode === 'tools' ? t('quickpaste.search_tools') : t('quickpaste.search')}
          value={mode === 'tools' ? toolFilter : search}
          onChange={e => mode === 'tools' ? setToolFilter(e.target.value) : setSearch(e.target.value)}
        />
      </div>

      {/* Main Content Area */}
      <div className="qp__content-wrap">
        {mode === 'tools' ? (
          /* ── Tools Grid ── */
          <div className="qp__tools">
            {filteredTools.map(tool => {
              const Icon = tool.icon;
              const isPinned = pinnedToolIds.includes(tool.id);
              return (
                <div key={tool.id} className="qp__tool-card-wrap">
                  <button
                    className={`qp__tool-card ${isPinned ? 'qp__tool-card--pinned' : ''}`}
                    onClick={() => {
                      if (tool.needsInput) {
                        setToolInputId(tool.id);
                        setToolInputValue('');
                      } else {
                        runTool(tool.id);
                      }
                    }}
                    title={t(`tools.${tool.id}`)}
                  >
                    <Icon size={18} className="qp__tool-icon" />
                    <span className="qp__tool-name">{t(`tools.${tool.id}`)}</span>
                  </button>
                  <button
                    className={`qp__tool-pin ${isPinned ? 'qp__tool-pin--active' : ''}`}
                    onClick={() => {
                      const next = isPinned
                        ? pinnedToolIds.filter(id => id !== tool.id)
                        : [...pinnedToolIds, tool.id];
                      setPinnedToolIds(next);
                      savePinnedTools(next);
                    }}
                    title={isPinned ? t('quickpaste.context.unpin') : t('quickpaste.context.pin')}
                  >
                    <IconPin size={10} />
                  </button>
                </div>
              );
            })}
          </div>
        ) : tab === 'vault' ? (
          /* ── Vault Tab ── */
          <VaultTab />
        ) : tab === 'snippets' ? (
          /* ── Snippets List ── */
          <div className="qp__list" ref={listRef}>
            {snippets.length === 0 ? (
              <div className="qp__empty">{t('quickpaste.no_snippets')}</div>
            ) : snippets.map((s, i) => (
              <div
                key={s.id}
                className={`qp__snippet-row ${i === activeIdx ? 'qp__row--active' : ''}`}
                onClick={() => {
                  setActiveIdx(i);
                  pasteSnippet(s);
                }}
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
              <div className="qp__empty">{t('quickpaste.no_clips')}</div>
            ) : clips.map((clip, i) => renderClipCard(clip, i))}
          </div>
        ) : (
          /* ── List View ── */
          <div className="qp__list" ref={listRef}>
            {clips.length === 0 ? (
              <div className="qp__empty">{t('quickpaste.no_clips')}</div>
            ) : clips.map((clip, i) => renderClipRow(clip, i))}
          </div>
        )}

        {/* ── Preview Panel (side overlay) ── */}
        {panelClip && (
          <div className={`qp__preview${panelIsEditor ? ' qp__preview--editor' : ''}${previewExpanded ? ' qp__preview--expanded' : ''}`}>
            <div className="qp__preview-header">
              <div className="qp__preview-heading">
                <span className="qp__preview-title">
                  {panelIsEditor ? t('actions.edit') : t('quickpaste.preview.title')}
                </span>
                <span className="qp__preview-subtitle">
                  {badgeLabel(panelClip.content_type, t as any)}
                  {panelIsEditor && editorDirty ? ' • *' : ''}
                  {panelClip.source_app ? ` • ${appName(panelClip.source_app)}` : ''}
                  {panelIsEditor && panelClip.content_type === 'image' && editorHasEditedImage ? ` • ${t('quickpaste.editor.edited')}` : ''}
                </span>
              </div>
              <div className="qp__preview-header-actions">
                <button
                  className="qp__icon-btn"
                  onClick={() => {
                    if (panelIsEditor) {
                      void closeEditorPanel();
                    } else {
                      setPreviewClip(null);
                    }
                  }}
                >
                  <IconClose size={12} />
                </button>
              </div>
            </div>
            <div className={`qp__preview-body${panelIsEditor ? ' qp__preview-body--editor' : ''}`}>
              {panelIsEditor ? (
                editorClip?.content_type === 'image' ? (
                  editorImageSrc ? (
                    <ImageEditor
                      key={`${editorClip.id}:${editorHasEditedImage ? 'edited' : 'original'}`}
                      imageSrc={editorImageSrc}
                      clipId={editorClip.id}
                      onOcr={(provider) => runOcr(editorClip, provider)}
                      hasAiOcr={canUseQuickPasteOcr}
                      onSaved={handleEditorImageSaved}
                      onDirtyChange={setEditorDirty}
                      registerExportImage={(exportImage) => { editorImageExportRef.current = exportImage; }}
                    />
                  ) : (
                    <div className="qp__preview-empty">{t('status.loading')}</div>
                  )
                ) : editorClip?.content_type === 'code' ? (
                  <CodeEditor
                    key={editorClip.id}
                    value={editorContent}
                    language={editorClip.code_language}
                    onChange={handleEditorChange}
                    onSave={saveEditorClip}
                  />
                ) : (
                  <TextEditor
                    key={editorClip?.id}
                    value={editorContent}
                    onChange={handleEditorChange}
                    onSave={saveEditorClip}
                  />
                )
              ) : panelClip.content_type === 'image' ? (
                <div className="qp__preview-image">
                  <QpThumb clipId={panelClip.id} />
                </div>
              ) : (
                <pre className="qp__preview-text">
                  {panelClip.privacy_flag ? t('quickpaste.private_content') : panelClip.content}
                </pre>
              )}
            </div>
            {!panelIsEditor && (
              <div className="qp__preview-meta">
                {panelClip.content_type !== 'image' && !panelClip.privacy_flag && (
                  <div className="qp__preview-stats">
                    <span>{panelClip.content.length} {t('quickpaste.preview.chars')}</span>
                    <span>{panelClip.content.split('\n').length} {t('quickpaste.preview.lines')}</span>
                    <span>{panelClip.content.split(/\s+/).filter(Boolean).length} {t('quickpaste.preview.words')}</span>
                  </div>
                )}
                {panelClip.source_app && (
                  <div className="qp__preview-row">
                    <span className="qp__preview-label">{t('quickpaste.preview.source')}</span>
                    <span>{appName(panelClip.source_app)}</span>
                  </div>
                )}
                <div className="qp__preview-row">
                  <span className="qp__preview-label">{t('quickpaste.preview.created')}</span>
                  <span>{new Date(panelClip.created_at).toLocaleString()}</span>
                </div>
                {panelClip.tags.length > 0 && (
                  <div className="qp__preview-row">
                    <span className="qp__preview-label">{t('quickpaste.preview.tags')}</span>
                    <span>{panelClip.tags.join(', ')}</span>
                  </div>
                )}
              </div>
            )}
            <div className={`qp__preview-actions${panelIsEditor ? ' qp__preview-actions--editor' : ''}`}>
              {panelIsEditor ? (
                <>
                  <button className="qp__preview-btn" onClick={pasteEditorClip}>
                    {t('quickpaste.context.paste')}
                  </button>
                  <button
                    className="qp__preview-btn"
                    onClick={editorClip?.content_type === 'image' ? saveEditorImage : saveEditorClip}
                    disabled={!editorDirty}
                  >
                    {t('actions.save')}
                  </button>
                </>
              ) : (
                <>
                  <button className="qp__preview-btn" onClick={() => pasteClip(panelClip)}>
                    {t('quickpaste.context.paste')}
                  </button>
                  <button className="qp__preview-btn" onClick={() => pastePlainText(panelClip)}>
                    {t('quickpaste.context.paste_plain')}
                  </button>
                  {canInlineEditClip(panelClip) && (
                    <button className="qp__preview-btn" onClick={() => { void openEditor(panelClip); }}>
                      {t('actions.edit')}
                    </button>
                  )}
                  {panelClip.content_type === 'image' && canUseQuickPasteOcr && (
                    <button className="qp__preview-btn" onClick={() => runOcr(panelClip)}>
                      {t('quickpaste.context.ocr')}
                    </button>
                  )}
                  {panelClip.content_type !== 'image' && (
                    <button className="qp__preview-btn" onClick={() => openTransform(panelClip)}>
                      {t('quickpaste.context.transform')}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ── Selection Toolbar ── */}
      {selectedIds.size > 0 && (
        <div className="qp__selection-bar">
          <span className="qp__selection-count">{selectedIds.size} {t('quickpaste.selected')}</span>
          <div className="qp__selection-actions">
            <button className="qp__sel-btn" onClick={sequentialPaste} title={t('quickpaste.sel_paste')}>
              <IconZap size={11} />
            </button>
            {selectedIds.size >= 2 && (
              <button className="qp__sel-btn" onClick={mergeSelected} title={t('quickpaste.sel_merge')}>
                <IconPlus size={11} />
              </button>
            )}
            <button className="qp__sel-btn" onClick={copySelected} title={t('quickpaste.sel_copy')}>
              <IconCopy size={11} />
            </button>
            <button className="qp__sel-btn" onClick={createSnippetFromSelected} title={t('quickpaste.sel_snippet')}>
              <IconNotes size={11} />
            </button>
            <button className="qp__sel-btn" onClick={() => { loadCollections(); setShowCollections(true); }} title={t('quickpaste.sel_collection')}>
              <IconCollection size={11} />
            </button>
            <button className="qp__sel-btn" onClick={selectAll} title={t('quickpaste.sel_all')}>
              <IconCheck size={11} />
            </button>
            <button className="qp__sel-btn" onClick={clearSelection} title={t('quickpaste.sel_clear')}>
              <IconClose size={11} />
            </button>
            <button className="qp__sel-btn qp__sel-btn--danger" onClick={deleteSelected} title={t('quickpaste.sel_delete')}>
              <IconDelete size={11} />
            </button>
          </div>
        </div>
      )}

      {/* Footer */}
      <div className="qp__footer">
        <div className="qp__footer-top">
          <div className="qp__footer-tools">
            {pinnedToolIds.map(tid => {
              const tool = TOOL_LIST.find(tl => tl.id === tid);
              if (!tool) return null;
              const Icon = tool.icon;
              return (
                <button
                  key={tid}
                  className="qp__footer-tool"
                  onClick={() => {
                    if (tool.needsInput) {
                      setToolInputId(tool.id);
                      setToolInputValue('');
                    } else {
                      runTool(tid);
                    }
                  }}
                  onContextMenu={e => {
                    e.preventDefault();
                    const next = pinnedToolIds.filter(id => id !== tid);
                    setPinnedToolIds(next);
                    savePinnedTools(next);
                  }}
                  title={`${t(`tools.${tool.id}`)} (${t('quickpaste.hint_rmb_unpin')})`}
                >
                  <Icon size={12} />
                </button>
              );
            })}
            {pinnedToolIds.length < 8 && (
              <button
                className="qp__footer-tool qp__footer-tool--add"
                onClick={() => setMode('tools')}
                title={t('quickpaste.tools')}
              >
                <IconPlus size={10} />
              </button>
            )}
          </div>
        </div>
        <div className="qp__footer-bottom">
          <span className="qp__hint"><kbd>↑↓</kbd> {t('quickpaste.hint_nav')}</span>
          <span className="qp__hint"><kbd>⏎</kbd> {t('quickpaste.hint_paste')}</span>
          <span className="qp__hint"><kbd>⇧⏎</kbd> {t('quickpaste.hint_plain')}</span>
          <span className="qp__hint"><kbd>␣</kbd> {t('quickpaste.hint_preview')}</span>
          <span className="qp__hint"><kbd>Del</kbd> {t('quickpaste.hint_remove')}</span>
          <span className="qp__hint"><kbd>Esc</kbd> {t('quickpaste.hint_close')}</span>
        </div>
      </div>

      {/* ── Context Menu Overlay ── */}
      {ctxClip && (
        <div className="qp__ctx" style={{ left: ctxPos.x, top: ctxPos.y }}>
          <button className="qp__ctx-item" onClick={() => { pasteClip(ctxClip); setCtxClip(null); }}>
            <IconZap size={12} /> {t('quickpaste.context.paste')}
          </button>
          <button className="qp__ctx-item" onClick={() => { pastePlainText(ctxClip); setCtxClip(null); }}>
            <IconType size={12} /> {t('quickpaste.context.paste_plain')}
          </button>
          <button className="qp__ctx-item" onClick={() => { navigator.clipboard.writeText(ctxClip.content); setCtxClip(null); }}>
            <IconCopy size={12} /> {t('quickpaste.context.copy')}
          </button>
          {canInlineEditClip(ctxClip) && (
            <button className="qp__ctx-item" onClick={() => { void openEditor(ctxClip); setCtxClip(null); }}>
              <IconPencil size={12} /> {t('actions.edit')}
            </button>
          )}
          <div className="qp__ctx-separator" />
          <button className="qp__ctx-item" onClick={() => { togglePin(ctxClip); setCtxClip(null); }}>
            <IconPin size={12} /> {ctxClip.pinned ? t('quickpaste.context.unpin') : t('quickpaste.context.pin')}
          </button>
          <button className="qp__ctx-item" onClick={() => { toggleFav(ctxClip); setCtxClip(null); }}>
            <IconStar size={12} /> {ctxClip.favorited ? t('quickpaste.context.unfavorite') : t('quickpaste.context.favorite')}
          </button>
          {ctxClip.content_type !== 'image' && canUseAiTask(aiReadiness, 'ai_transforms', { sensitive: ctxClip.privacy_flag }) && (
            <button
              className="qp__ctx-item"
              onClick={() => { openTransform(ctxClip, 'ai'); setCtxClip(null); }}
            >
              <IconBrain size={12} /> {t('quickpaste.context.ai_transform')}
            </button>
          )}
          {ctxClip.content_type !== 'image' && (
            <button className="qp__ctx-item" onClick={() => { openTransform(ctxClip); setCtxClip(null); }}>
              <IconZap size={12} /> {t('quickpaste.context.transform')}
            </button>
          )}
          {(ctxClip.content_type === 'link' || ctxClip.source_url) && (
            <button className="qp__ctx-item" onClick={async () => {
              const url = ctxClip.content_type === 'link' ? ctxClip.content.trim() : (ctxClip.source_url || '');
              if (url) {
                invoke('open_url_in_browser', { url }).catch((e: unknown) => console.error('open_url_in_browser:', e));
              }
              await invoke('close_quickpaste', {});
              setCtxClip(null);
            }}>
              <IconLink size={12} /> {t('webviewer.open_in_browser', 'Open in Browser')}
            </button>
          )}
          {ctxClip.content_type === 'image' && canUseQuickPasteOcr && (
            <>
              <button className="qp__ctx-item" onClick={() => { runOcr(ctxClip); setCtxClip(null); }}>
                <IconEye size={12} /> {t('quickpaste.context.ocr')}
              </button>
            </>
          )}
          {/* ── Smart tools based on content type ── */}
          {SMART_TOOLS[ctxClip.content_type] && (
            <>
              <div className="qp__ctx-separator" />
              <div className="qp__ctx-label">{t('quickpaste.context.quick_tools')}</div>
              {SMART_TOOLS[ctxClip.content_type].map(st => {
                const tool = TOOL_LIST.find(tl => tl.id === st.id);
                if (!tool) return null;
                const Icon = tool.icon;
                return (
                  <button
                    key={st.id}
                    className="qp__ctx-item"
                    onClick={() => {
                      if (tool.needsInput) {
                        // Run tool with clip content as input
                        runTool(st.id, ctxClip.content);
                      } else {
                        runTool(st.id);
                      }
                      setCtxClip(null);
                    }}
                  >
                    <Icon size={12} /> {t(`tools.${st.id}`)}
                  </button>
                );
              })}
            </>
          )}
          <div className="qp__ctx-separator" />
          <button className="qp__ctx-item" onClick={() => { createSnippetFromClip(ctxClip); setCtxClip(null); }}>
            <IconNotes size={12} /> {t('quickpaste.context.create_snippet')}
          </button>
          <button className="qp__ctx-item" onClick={() => { loadCollections(); setShowCollections(true); }}>
            <IconCollection size={12} /> {t('quickpaste.context.add_collection')}
          </button>
          <button className="qp__ctx-item" onClick={() => { openMainWindow(); setCtxClip(null); }}>
            <IconClipboardList size={12} /> {t('quickpaste.context.open_main')}
          </button>
          <button className="qp__ctx-item qp__ctx-item--danger" onClick={() => { deleteClip(ctxClip); setCtxClip(null); }}>
            <IconDelete size={12} /> {t('quickpaste.context.delete')}
          </button>
        </div>
      )}

      {/* ── Tool Input Overlay ── */}
      {toolInputId && (
        <div className="qp__overlay">
          <div className="qp__tool-input-popup">
            <div className="qp__tool-input-header">
              <span>{toolInputId ? t(`tools.${toolInputId}`) : ''}</span>
              <button className="qp__icon-btn" onClick={() => setToolInputId(null)}>
                <IconClose size={12} />
              </button>
            </div>
            <input
              className="qp__tool-input-field"
              placeholder={t('quickpaste.tool_input')}
              value={toolInputValue}
              onChange={e => setToolInputValue(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { runTool(toolInputId, toolInputValue); setToolInputId(null); } }}
              autoFocus
            />
            <button className="qp__tool-input-run" onClick={() => { runTool(toolInputId, toolInputValue); setToolInputId(null); }}>
              {t('quickpaste.tool_run')}
            </button>
          </div>
        </div>
      )}

      {/* ── Transform Overlay ── */}
      {transformClip && (
        <div className="qp__overlay">
          <div className="qp__transform-popup">
            <div className="qp__transform-header">
              <span>{t('quickpaste.transform.title')}</span>
              <button className="qp__icon-btn" onClick={() => { setTransformClip(null); setTransformMode('all'); }}>
                <IconClose size={12} />
              </button>
            </div>
            <div className="qp__transform-status">
              <span className="qp__transform-badge">
                {t(transformMode === 'ai' ? 'quickpaste.transform.ai_mode' : 'quickpaste.transform.all_mode')}
              </span>
              {(() => {
                const fs = getFeatureStatus(aiReadiness, 'ai_transforms');
                const actionable = !fs.available && fs.actionRoute;
                return (
                  <span
                    className={`qp__transform-badge${aiReadiness.canUseAnyAi ? '' : ' qp__transform-badge--danger'}${actionable ? ' qp__transform-badge--actionable' : ''}`}
                    title={fs.actionKey ? t(fs.actionKey) : undefined}
                    onClick={actionable ? navigateToAiSetup : undefined}
                    style={actionable ? { cursor: 'pointer', textDecoration: 'underline' } : undefined}
                  >
                    {fs.badge} {t(aiReadiness.canUseAnyAi ? localAiModeLabelKey(aiReadiness.mode) : 'settings.ai.status_needs_setup')}
                  </span>
                );
              })()}
            </div>
            <div className="qp__transform-list">
              {transformMode === 'ai' && !canUseAiTask(aiReadiness, 'ai_transforms', { sensitive: transformClip?.privacy_flag }) && (
                <div className="qp__transform-note">{t('quickpaste.ai_setup_required')}</div>
              )}
              {(transformMode === 'ai' ? groupedTransforms.ai : []).map(tr => (
                <button
                  key={tr.id}
                  className="qp__transform-item qp__transform-item--ai"
                  onClick={() => applyTransform(tr.id)}
                  disabled={transforming || !canUseAiTask(aiReadiness, 'ai_transforms', { sensitive: transformClip?.privacy_flag })}
                >
                  <span className="qp__transform-name">{tr.name}</span>
                  <span className="qp__transform-desc">{tr.description}</span>
                </button>
              ))}
              {transformMode === 'all' && groupedTransforms.ai.length > 0 && aiReadiness.mode !== 'no_ai' && (
                <>
                  <div className="qp__transform-group-label">{t('quickpaste.transform.ai_group')}</div>
                  {groupedTransforms.ai.map(tr => (
                    <button
                      key={tr.id}
                      className="qp__transform-item qp__transform-item--ai"
                      onClick={() => applyTransform(tr.id)}
                      disabled={transforming || !canUseAiTask(aiReadiness, 'ai_transforms', { sensitive: transformClip?.privacy_flag })}
                    >
                      <span className="qp__transform-name">{tr.name}</span>
                      <span className="qp__transform-desc">{tr.description}</span>
                    </button>
                  ))}
                </>
              )}
              {transformMode === 'all' && groupedTransforms.standard.length > 0 && (
                <>
                  <div className="qp__transform-group-label">{t('quickpaste.transform.standard_group')}</div>
                  {groupedTransforms.standard.map(tr => (
                    <button
                      key={tr.id}
                      className="qp__transform-item"
                      onClick={() => applyTransform(tr.id)}
                      disabled={transforming}
                    >
                      <span className="qp__transform-name">{tr.name}</span>
                      <span className="qp__transform-desc">{tr.description}</span>
                    </button>
                  ))}
                </>
              )}
              {transforms.length === 0 && (
                <div className="qp__empty">{t('quickpaste.no_clips')}</div>
              )}
              {transformMode === 'ai' && groupedTransforms.ai.length === 0 && (
                <div className="qp__empty">{t('quickpaste.transform.no_ai_transforms')}</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Collections Popup ── */}
      {showCollections && (
        <div className="qp__overlay" onClick={() => setShowCollections(false)}>
          <div className="qp__collections-popup" onClick={e => e.stopPropagation()}>
            <div className="qp__collections-header">
              <span>{t('quickpaste.collections_title')}</span>
              <button className="qp__icon-btn" onClick={() => setShowCollections(false)}>
                <IconClose size={12} />
              </button>
            </div>
            <div className="qp__collections-list">
              {collections.length === 0 ? (
                <div className="qp__empty">{t('quickpaste.no_collections')}</div>
              ) : (
                collections.map(col => (
                  <button
                    key={col.id}
                    className="qp__collections-item"
                    onClick={() => addToCollection(col.id)}
                  >
                    <span className="qp__collections-icon">{col.icon || '[=]'}</span>
                    <span>{col.name}</span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── OCR Status Toast ── */}
      {ocrStatus && (
        <div className="qp__toast">{ocrStatus}</div>
      )}

      {/* ── Help / Guide Overlay ── */}
      {showHelp && (
        <div className="qp__overlay" onClick={() => setShowHelp(false)}>
          <div className="qp__help" onClick={e => e.stopPropagation()}>
            <div className="qp__help-header">
              <span>{t('quickpaste.help_title')}</span>
              <button className="qp__icon-btn" onClick={() => setShowHelp(false)}>
                <IconClose size={12} />
              </button>
            </div>
            <div className="qp__help-body">
              {/* Keyboard shortcuts */}
              <div className="qp__help-section">
                <div className="qp__help-section-title">{t('quickpaste.help.shortcuts')}</div>
                <div className="qp__help-grid">
                  <div className="qp__help-key"><kbd>↑↓</kbd><span>{t('quickpaste.help.key_nav')}</span></div>
                  <div className="qp__help-key"><kbd>Enter</kbd><span>{t('quickpaste.help.key_paste')}</span></div>
                  <div className="qp__help-key"><kbd>⇧ Enter</kbd><span>{t('quickpaste.help.key_plain')}</span></div>
                  <div className="qp__help-key"><kbd>Space</kbd><span>{t('quickpaste.help.key_preview')}</span></div>
                  <div className="qp__help-key"><kbd>Ctrl+T</kbd><span>{t('quickpaste.help.key_transform')}</span></div>
                  <div className="qp__help-key"><kbd>Ctrl+G</kbd><span>{t('quickpaste.help.key_grid')}</span></div>
                  <div className="qp__help-key"><kbd>Del</kbd><span>{t('quickpaste.help.key_delete')}</span></div>
                  <div className="qp__help-key"><kbd>Tab</kbd><span>{t('quickpaste.help.key_tab')}</span></div>
                  <div className="qp__help-key"><kbd>`</kbd><span>{t('quickpaste.help.key_tools')}</span></div>
                  <div className="qp__help-key"><kbd>1–9</kbd><span>{t('quickpaste.help.key_quick')}</span></div>
                  <div className="qp__help-key"><kbd>Esc</kbd><span>{t('quickpaste.help.key_esc')}</span></div>
                  <div className="qp__help-key"><kbd>{t('quickpaste.help.key_rmb')}</kbd><span>{t('quickpaste.help.key_context')}</span></div>
                </div>
              </div>

              {/* Features */}
              <div className="qp__help-section">
                <div className="qp__help-section-title">{t('quickpaste.help.features')}</div>
                <div className="qp__help-items">
                  <div className="qp__help-item">
                    <span className="qp__help-item-title">{t('quickpaste.help.feat_tabs')}</span>
                    <span className="qp__help-item-desc">{t('quickpaste.help.feat_tabs_desc')}</span>
                  </div>
                  <div className="qp__help-item">
                    <span className="qp__help-item-title">{t('quickpaste.help.feat_filter')}</span>
                    <span className="qp__help-item-desc">{t('quickpaste.help.feat_filter_desc')}</span>
                  </div>
                  <div className="qp__help-item">
                    <span className="qp__help-item-title">{t('quickpaste.help.feat_tools')}</span>
                    <span className="qp__help-item-desc">{t('quickpaste.help.feat_tools_desc')}</span>
                  </div>
                  <div className="qp__help-item">
                    <span className="qp__help-item-title">{t('quickpaste.help.feat_pin')}</span>
                    <span className="qp__help-item-desc">{t('quickpaste.help.feat_pin_desc')}</span>
                  </div>
                  <div className="qp__help-item">
                    <span className="qp__help-item-title">{t('quickpaste.help.feat_ctx')}</span>
                    <span className="qp__help-item-desc">{t('quickpaste.help.feat_ctx_desc')}</span>
                  </div>
                  <div className="qp__help-item">
                    <span className="qp__help-item-title">{t('quickpaste.help.feat_preview')}</span>
                    <span className="qp__help-item-desc">{t('quickpaste.help.feat_preview_desc')}</span>
                  </div>
                </div>
              </div>

              {/* Icon legend */}
              <div className="qp__help-section">
                <div className="qp__help-section-title">{t('quickpaste.help.icons')}</div>
                <div className="qp__help-grid">
                  <div className="qp__help-key"><IconPin size={12} /><span>{t('quickpaste.help.icon_pin')}</span></div>
                  <div className="qp__help-key"><IconStar size={12} /><span>{t('quickpaste.help.icon_star')}</span></div>
                  <div className="qp__help-key"><IconEyeOff size={12} /><span>{t('quickpaste.help.icon_private')}</span></div>
                  <div className="qp__help-key"><IconLayoutGrid size={12} /><span>{t('quickpaste.help.icon_grid')}</span></div>
                  <div className="qp__help-key"><IconList size={12} /><span>{t('quickpaste.help.icon_list')}</span></div>
                  <div className="qp__help-key"><IconWrench size={12} /><span>{t('quickpaste.help.icon_tools')}</span></div>
                  <div className="qp__help-key"><IconZap size={12} /><span>{t('quickpaste.help.icon_transform')}</span></div>
                  <div className="qp__help-key"><IconLight size={12} /><span>{t('quickpaste.help.icon_help')}</span></div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
