// NoteEditor.tsx — Full-featured TipTap WYSIWYG editor
import { useState, useEffect, useCallback, useRef, useMemo, useLayoutEffect } from 'react';
import type { CSSProperties, RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { useEditor, EditorContent, Editor } from '@tiptap/react';
import { TextSelection } from '@tiptap/pm/state';
import StarterKit from '@tiptap/starter-kit';
import 'katex/dist/katex.min.css';
import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import { Table } from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableHeader from '@tiptap/extension-table-header';
import TableCell from '@tiptap/extension-table-cell';
import TextAlign from '@tiptap/extension-text-align';
import { TextStyleKit } from '@tiptap/extension-text-style';
import Highlight from '@tiptap/extension-highlight';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Superscript from '@tiptap/extension-superscript';
import Subscript from '@tiptap/extension-subscript';
import Youtube from '@tiptap/extension-youtube';

import {
  IconBold, IconItalic, IconUnderline, IconStrikethrough,
  IconHeading1, IconHeading2, IconHeading3,
  IconListIcon, IconListOrdered, IconCheckSquare,
  IconCode2, IconQuote, IconMinus, IconUndo, IconRedo,
  IconImageIcon, IconTable,
  IconAlignLeft, IconAlignCenter, IconAlignRight,
  IconStar, IconPin, IconDelete, IconSave, IconArrowLeft,
  IconClock, IconRotate,
  IconNotes, IconPlus, IconChevronDown, IconShare2, IconDownload, IconMail,
  IconHighlighter, IconPalette, IconSuperscript,
  IconSubscript, IconYoutube,
  IconSmile, IconSearch, IconReplace, IconClose, IconGitBranch, IconSigma,
  IconSparkles, IconSpellCheck, IconWand,
} from '../common/BrutalIcons';
import { invoke } from '@tauri-apps/api/core';
import { useNoteStore } from '../../store/noteStore';
import { useClipStore } from '../../store/clipStore';
import { useDragClipStore } from '../../store/dragClipStore';
import { useAppDialogs } from '../common/AppDialogs';
import { canUseAiTask, getFeatureStatus, navigateToAiSetup } from '../../lib/aiCapabilities';
import { useAiSessionStats } from '../../store/aiSessionStats';
import { useAiReadiness } from '../../lib/aiReadiness';
import { localAiModeLabelKey } from '../../lib/localAi';
import { NOTE_AI_ACTIONS, TRANSLATE_LANGUAGES } from '../../lib/composeAiActions';
import { buildNoteExportHtml } from '../../lib/noteExport';
import { checkText, detectLang, fixAll, type SpellError, type SpellLang } from '../../lib/spellcheck';
import { detectCodeLanguage } from '../../lib/syntaxHighlight';
import {
  applyNoteTextTransform,
  autoFormatNoteText,
  cleanNoteText,
  getNoteTextScope,
  type NoteTextScopeKind,
} from '../../lib/noteTextTools';
import { findNextTextMatch, findTextMatches } from '../../lib/prosemirrorTextSearch';
import { NOTE_SAVE_EVENT, NotesCodeBlock } from './NoteCodeBlockView';
import './NoteEditor.css';

/* ── Font sizes ── */
const FONT_SIZES = [
  { label: '12', value: '12px' },
  { label: '14', value: '14px' },
  { label: '16', value: '16px' },
  { label: '18', value: '18px' },
  { label: '22', value: '22px' },
  { label: '28', value: '28px' },
  { label: '36', value: '36px' },
  { label: '48', value: '48px' },
];

/* ── Font categories (all bundled locally via @fontsource) ── */
const FONT_CATEGORIES = [
  { label: 'Sans-Serif', fonts: ['Inter', 'Roboto', 'Open Sans', 'Lato', 'Montserrat', 'Poppins', 'Nunito', 'Raleway', 'Work Sans', 'Outfit'] },
  { label: 'Serif', fonts: ['Merriweather', 'Playfair Display', 'Lora', 'PT Serif', 'Crimson Text', 'Libre Baskerville', 'EB Garamond', 'Cormorant'] },
  { label: 'Monospace', fonts: ['JetBrains Mono', 'Fira Code', 'Source Code Pro', 'IBM Plex Mono', 'Space Mono', 'Ubuntu Mono'] },
  {
    label: '✦ Calligraphy', fonts: [
      'Alex Brush', 'Allura', 'Pinyon Script', 'Tangerine', 'Marck Script',
      'Rouge Script', 'Italianno', 'Petit Formal Script', 'Corinthia',
      'Great Vibes', 'Sacramento',
    ]
  },
  {
    label: '✎ Handwriting', fonts: [
      'Caveat', 'Dancing Script', 'Pacifico', 'Satisfy',
      'Kalam', 'Patrick Hand', 'Indie Flower', 'Shadows Into Light', 'Amatic SC',
      'Permanent Marker', 'Architects Daughter', 'Handlee', 'Gloria Hallelujah',
    ]
  },
  {
    label: '♛ Elegant', fonts: [
      'Cinzel', 'Spectral', 'Abril Fatface',
      'Yeseva One', 'Poiret One', 'Didact Gothic',
    ]
  },
  {
    label: '★ Decorative', fonts: [
      'Lobster', 'Righteous', 'Comfortaa', 'Bungee',
      'Orbitron', 'Audiowide', 'Monoton',
    ]
  },
  { label: '⌨ Terminal', fonts: ['VT323', 'Press Start 2P', 'Share Tech Mono'] },
];

/* ── Fonts with Cyrillic (Russian/Ukrainian) support ── */
const CYRILLIC_FONTS = new Set([
  'Inter', 'Roboto', 'Open Sans', 'Montserrat', 'Nunito', 'Raleway',
  'Merriweather', 'Playfair Display', 'Lora', 'PT Serif', 'EB Garamond', 'Cormorant',
  'JetBrains Mono', 'Fira Code', 'Source Code Pro', 'IBM Plex Mono', 'Ubuntu Mono',
  'Marck Script', 'Great Vibes', 'Caveat', 'Pacifico', 'Amatic SC',
  'Spectral', 'Yeseva One', 'Poiret One', 'Didact Gothic',
  'Lobster', 'Comfortaa', 'Press Start 2P',
]);

/* ── Color palette ── */
const COLOR_PALETTE = [
  '#000000', '#434343', '#666666', '#999999', '#cccccc', '#ffffff',
  '#e53935', '#d81b60', '#8e24aa', '#5e35b1', '#3949ab', '#1e88e5',
  '#039be5', '#00acc1', '#00897b', '#43a047', '#7cb342', '#c0ca33',
  '#fdd835', '#ffb300', '#fb8c00', '#f4511e', '#6d4c41', '#546e7a',
];

/* ── Emoji categories ── */
const EMOJI_CATEGORIES = [
  { label: '😀 Smileys', emojis: ['😀', '😃', '😄', '😁', '😅', '😂', '🤣', '😊', '😇', '🙂', '😉', '😌', '😍', '🥰', '😘', '😗', '😙', '😚', '😋', '😛', '😜', '🤪', '😝', '🤑', '🤗', '🤭', '🤫', '🤔', '🤐', '🤨', '😐', '😑', '😶', '😏', '😒', '🙄', '😬', '😮‍💨', '🤥', '😌', '😔', '😪', '🤤', '😴'] },
  { label: '👋 Hands', emojis: ['👋', '🤚', '🖐️', '✋', '🖖', '👌', '🤌', '🤏', '✌️', '🤞', '🤟', '🤘', '🤙', '👈', '👉', '👆', '🖕', '👇', '☝️', '👍', '👎', '✊', '👊', '🤛', '🤜', '👏', '🙌', '👐', '🤲', '🤝', '🙏'] },
  { label: '🎉 Objects', emojis: ['🎉', '🎊', '🎈', '🎁', '🏆', '🥇', '⭐', '🌟', '✨', '💫', '🔥', '💯', '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '✅', '❌', '⚠️', '🚀', '💡', '📌', '📎', '✏️', '📝', '📊', '📈', '💻', '⌨️', '🖥️', '📱', '⏰', '🔔', '🔑', '🔒'] },
  { label: '🏳️ Symbols', emojis: ['➡️', '⬅️', '⬆️', '⬇️', '↗️', '↘️', '↙️', '↖️', '↕️', '↔️', '🔄', '⏩', '⏪', '▶️', '◀️', '🔼', '🔽', '➕', '➖', '✖️', '➗', '♾️', '💲', '📧', '©️', '®️', '™️'] },
];

/* ── Slash command items ── */
const SLASH_COMMANDS = [
  { label: 'Heading 1', icon: '𝐇₁', command: 'heading1', group: 'Text' },
  { label: 'Heading 2', icon: '𝐇₂', command: 'heading2', group: 'Text' },
  { label: 'Heading 3', icon: '𝐇₃', command: 'heading3', group: 'Text' },
  { label: 'Bullet List', icon: '•', command: 'bulletList', group: 'Lists' },
  { label: 'Numbered List', icon: '1.', command: 'orderedList', group: 'Lists' },
  { label: 'Task List', icon: '☑', command: 'taskList', group: 'Lists' },
  { label: 'Blockquote', icon: '"', command: 'blockquote', group: 'Blocks' },
  { label: 'Code Block', icon: '</>', command: 'codeBlock', group: 'Blocks' },
  { label: 'Horizontal Rule', icon: '—', command: 'hr', group: 'Blocks' },
  { label: 'Table (3×3)', icon: '▦', command: 'table', group: 'Media' },
  { label: 'Image (URL)', icon: '📷', command: 'image', group: 'Media' },
  { label: 'YouTube Video', icon: '▶️', command: 'youtube', group: 'Media' },
  { label: 'Mermaid Diagram', icon: '📊', command: 'mermaid', group: 'Advanced' },
  { label: 'Math (KaTeX)', icon: 'Σ', command: 'math', group: 'Advanced' },
];

type PopupAlign = 'left' | 'right';

function calculateClampedPopupStyle(
  anchor: HTMLElement,
  popupWidth: number,
  preferredAlign: PopupAlign,
): CSSProperties {
  const container = anchor.closest('.cn-notes-view');
  const containerRect = container instanceof HTMLElement
    ? container.getBoundingClientRect()
    : document.documentElement.getBoundingClientRect();
  const anchorRect = anchor.getBoundingClientRect();
  const anchorOffsetLeft = anchorRect.left - containerRect.left;
  const preferredLeft = preferredAlign === 'left'
    ? anchorOffsetLeft
    : anchorOffsetLeft + anchorRect.width - popupWidth;
  const minLeft = 8;
  const maxLeft = Math.max(minLeft, containerRect.width - popupWidth - 8);
  const clampedLeft = Math.min(Math.max(preferredLeft, minLeft), maxLeft);

  return {
    left: `${clampedLeft - anchorOffsetLeft}px`,
    right: 'auto',
  };
}

function useClampedPopupStyle(
  anchorRef: RefObject<HTMLElement | null>,
  isOpen: boolean,
  popupWidth: number,
  preferredAlign: PopupAlign,
): CSSProperties | undefined {
  const [style, setStyle] = useState<CSSProperties>();

  useLayoutEffect(() => {
    if (!isOpen) {
      setStyle(undefined);
      return undefined;
    }

    const anchor = anchorRef.current;
    if (!anchor) {
      setStyle(undefined);
      return undefined;
    }

    const update = () => {
      setStyle(calculateClampedPopupStyle(anchor, popupWidth, preferredAlign));
    };

    const animationFrame = window.requestAnimationFrame(update);
    const container = anchor.closest('.cn-notes-view');
    const observer = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(update)
      : null;

    observer?.observe(anchor);
    if (container instanceof HTMLElement) {
      observer?.observe(container);
    }

    window.addEventListener('resize', update);

    return () => {
      window.cancelAnimationFrame(animationFrame);
      observer?.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [anchorRef, isOpen, popupWidth, preferredAlign]);

  return style;
}


/* ═══════════════════════════════════════════ */
export function NoteEditor() {
  const { t } = useTranslation();
  const { showAlert, showConfirm, showPrompt } = useAppDialogs();

  const activeNote = useNoteStore((s) => s.activeNote);
  const notes = useNoteStore((s) => s.notes);
  const versions = useNoteStore((s) => s.versions);
  const updateNote = useNoteStore((s) => s.updateNote);
  const deleteNote = useNoteStore((s) => s.deleteNote);
  const toggleFavorite = useNoteStore((s) => s.toggleFavorite);
  const togglePinned = useNoteStore((s) => s.togglePinned);
  const saveVersion = useNoteStore((s) => s.saveVersion);
  const restoreVersion = useNoteStore((s) => s.restoreVersion);
  const deselectNote = useNoteStore((s) => s.deselectNote);
  const selectNote = useNoteStore((s) => s.selectNote);
  const createNote = useNoteStore((s) => s.createNote);
  const registerEditorInsert = useNoteStore((s) => s.registerEditorInsert);
  const unregisterEditorInsert = useNoteStore((s) => s.unregisterEditorInsert);

  const selectedClipIds = useClipStore((s) => s.selectedClipIds);
  const clearSelection = useClipStore((s) => s.clearSelection);
  const clips = useClipStore((s) => s.clips);

  const [title, setTitle] = useState('');
  const [showNotesList, setShowNotesList] = useState(false);
  const [showFontPicker, setShowFontPicker] = useState(false);
  const [showFontSize, setShowFontSize] = useState(false);
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [showEmoji, setShowEmoji] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [showAiMenu, setShowAiMenu] = useState(false);
  const [showVersions, setShowVersions] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [showSlash, setShowSlash] = useState(false);
  const [slashFilter, setSlashFilter] = useState('');
  const [slashPos, setSlashPos] = useState<{ top: number; left: number } | null>(null);
  const [autoSaveStatus, setAutoSaveStatus] = useState<'saved' | 'saving' | 'idle'>('saved');
  const autoSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const notesListRef = useRef<HTMLDivElement>(null);
  const fontPickerRef = useRef<HTMLDivElement>(null);
  const colorPickerRef = useRef<HTMLDivElement>(null);
  const emojiRef = useRef<HTMLDivElement>(null);
  const slashRef = useRef<HTMLDivElement>(null);
  const fontSizeRef = useRef<HTMLDivElement>(null);
  const shareRef = useRef<HTMLDivElement>(null);
  const versionsRef = useRef<HTMLDivElement>(null);
  const autoSaveRef = useRef<((html: string) => void) | null>(null);
  const editorBodyRef = useRef<HTMLDivElement>(null);
  const [currentFont, setCurrentFont] = useState('');
  const [currentFontSize, setCurrentFontSize] = useState('');
  const [aiBusyAction, setAiBusyAction] = useState<string | null>(null);
  const [spellErrors, setSpellErrors] = useState<SpellError[]>([]);
  const { readiness: aiReadiness } = useAiReadiness({
    detail: showAiMenu ? 'full' : 'basic',
  });
  const [spellLang, setSpellLang] = useState<SpellLang | null>(null);
  const [spellScope, setSpellScope] = useState<NoteTextScopeKind | null>(null);
  const [isCheckingSpelling, setIsCheckingSpelling] = useState(false);
  const [isFixingSpelling, setIsFixingSpelling] = useState(false);
  const aiMenuRef = useRef<HTMLDivElement>(null);

  const getFontCategoryLabel = useCallback((label: string) => {
    switch (label) {
      case 'Sans-Serif':
        return t('editor.font_categories.sans', 'Sans-Serif');
      case 'Serif':
        return t('editor.font_categories.serif', 'Serif');
      case 'Monospace':
        return t('editor.font_categories.mono', 'Monospace');
      case '✦ Calligraphy':
        return t('editor.font_categories.calligraphy', 'Calligraphy');
      case '✎ Handwriting':
        return t('editor.font_categories.handwriting', 'Handwriting');
      case '♛ Elegant':
        return t('editor.font_categories.elegant', 'Elegant');
      case '★ Decorative':
        return t('editor.font_categories.decorative', 'Decorative');
      case '⌨ Terminal':
        return t('editor.font_categories.terminal', 'Terminal');
      default:
        return label;
    }
  }, [t]);

  const getEmojiCategoryLabel = useCallback((label: string) => {
    switch (label) {
      case '😀 Smileys':
        return t('editor.emoji_categories.smileys', '😀 Smileys');
      case '👋 Hands':
        return t('editor.emoji_categories.hands', '👋 Hands');
      case '🎉 Objects':
        return t('editor.emoji_categories.objects', '🎉 Objects');
      case '🏳️ Symbols':
        return t('editor.emoji_categories.symbols', '🏳️ Symbols');
      default:
        return label;
    }
  }, [t]);

  const getSlashCommandLabel = useCallback((command: string) => {
    switch (command) {
      case 'heading1':
        return t('editor.slash.heading1', 'Heading 1');
      case 'heading2':
        return t('editor.slash.heading2', 'Heading 2');
      case 'heading3':
        return t('editor.slash.heading3', 'Heading 3');
      case 'bulletList':
        return t('editor.slash.bullet_list', 'Bullet List');
      case 'orderedList':
        return t('editor.slash.ordered_list', 'Numbered List');
      case 'taskList':
        return t('editor.slash.task_list', 'Task List');
      case 'blockquote':
        return t('editor.slash.blockquote', 'Blockquote');
      case 'codeBlock':
        return t('editor.slash.code_block', 'Code Block');
      case 'hr':
        return t('editor.slash.horizontal_rule', 'Horizontal Rule');
      case 'table':
        return t('editor.slash.table', 'Table (3x3)');
      case 'image':
        return t('editor.slash.image', 'Image (URL)');
      case 'youtube':
        return t('editor.slash.youtube', 'YouTube Video');
      case 'mermaid':
        return t('editor.slash.mermaid', 'Mermaid Diagram');
      case 'math':
        return t('editor.slash.math', 'Math (KaTeX)');
      default:
        return command;
    }
  }, [t]);

  const getSlashGroupLabel = useCallback((group: string) => {
    switch (group) {
      case 'Text':
        return t('editor.slash_groups.text', 'Text');
      case 'Lists':
        return t('editor.slash_groups.lists', 'Lists');
      case 'Blocks':
        return t('editor.slash_groups.blocks', 'Blocks');
      case 'Media':
        return t('editor.slash_groups.media', 'Media');
      case 'Advanced':
        return t('editor.slash_groups.advanced', 'Advanced');
      default:
        return group;
    }
  }, [t]);

  const notesPopupStyle = useClampedPopupStyle(notesListRef, showNotesList, 280, 'left');
  const aiMenuStyle = useClampedPopupStyle(aiMenuRef, showAiMenu, 260, 'right');
  const colorPopupStyle = useClampedPopupStyle(colorPickerRef, showColorPicker, 192, 'left');
  const fontPopupStyle = useClampedPopupStyle(fontPickerRef, showFontPicker, 240, 'left');
  const fontSizePopupStyle = useClampedPopupStyle(fontSizeRef, showFontSize, 120, 'left');
  const emojiPopupStyle = useClampedPopupStyle(emojiRef, showEmoji, 320, 'left');
  const shareMenuStyle = useClampedPopupStyle(shareRef, showShare, 200, 'right');
  const versionsPopupStyle = useClampedPopupStyle(versionsRef, showVersions, 340, 'right');

  // Stable extensions array — prevents editor recreation on re-renders
  const extensions = useMemo(() => [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      codeBlock: false,
    }),
    NotesCodeBlock.configure({
      enableTabIndentation: true,
    }),
    Image.configure({ inline: true, allowBase64: true }),
    Placeholder.configure({ placeholder: t('editor.start_writing', 'Start writing... (type / for commands)') }),
    Table.configure({ resizable: true }),
    TableRow, TableHeader, TableCell,
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    TextStyleKit,
    Highlight.configure({ multicolor: true }),
    TaskList, TaskItem.configure({ nested: true }),
    Superscript, Subscript,
    Youtube.configure({ inline: false, ccLanguage: 'en' }),
  ], [t]);

  // Helper: extract current marks safely
  const extractMarks = useCallback((ed: ReturnType<typeof useEditor>) => {
    try {
      if (!ed) return;
      const attrs = ed.getAttributes('textStyle');
      setCurrentFont(attrs?.fontFamily || '');
      setCurrentFontSize(attrs?.fontSize || '');
    } catch { /* editor might be in transition */ }
  }, []);

  const editor = useEditor({
    extensions,
    content: activeNote?.content || '',
    immediatelyRender: false,
    onUpdate: ({ editor: ed }: { editor: Editor }) => {
      try {
        autoSaveRef.current?.(ed.getHTML());
      } catch (e) {
        console.error('[NoteEditor] autoSave in onUpdate failed:', e);
      }

      // Track marks
      extractMarks(ed);

      try {
        // Slash command detection
        const { from } = ed.state.selection;
        const textBefore = ed.state.doc.textBetween(Math.max(0, from - 20), from);
        const match = textBefore.match(/\/([a-zA-Z0-9]*)$/);
        if (match) {
          setSlashFilter(match[1].toLowerCase());
          const coords = ed.view.coordsAtPos(from);
          const editorEl = ed.view.dom.closest('.cn-notes-view');
          if (editorEl) {
            const rect = editorEl.getBoundingClientRect();
            setSlashPos({ top: coords.bottom - rect.top + 4, left: coords.left - rect.left });
          } else {
            setSlashPos({ top: coords.bottom + 4, left: coords.left });
          }
          setShowSlash(true);
        } else {
          setShowSlash(false);
        }
      } catch (e) {
        console.error('[NoteEditor] slash detection in onUpdate failed:', e);
      }
    },
    onSelectionUpdate: ({ editor: ed }: { editor: Editor }) => {
      extractMarks(ed as any);
    },
  });

  // Sync title when note changes
  useEffect(() => {
    if (activeNote) {
      setTitle(activeNote.title);
      if (editor && editor.getHTML() !== activeNote.content) {
        editor.commands.setContent(activeNote.content || '');
      }
    }
  }, [activeNote?.id]);

  // Close popups on outside click
  useEffect(() => {
    const anyOpen = showNotesList || showFontPicker || showColorPicker || showEmoji || showFontSize || showAiMenu || showShare || showVersions;
    if (!anyOpen) return;
    const handler = (e: MouseEvent) => {
      if (showNotesList && notesListRef.current && !notesListRef.current.contains(e.target as Node)) setShowNotesList(false);
      if (showFontPicker && fontPickerRef.current && !fontPickerRef.current.contains(e.target as Node)) setShowFontPicker(false);
      if (showColorPicker && colorPickerRef.current && !colorPickerRef.current.contains(e.target as Node)) setShowColorPicker(false);
      if (showEmoji && emojiRef.current && !emojiRef.current.contains(e.target as Node)) setShowEmoji(false);
      if (showFontSize && fontSizeRef.current && !fontSizeRef.current.contains(e.target as Node)) setShowFontSize(false);
      if (showAiMenu && aiMenuRef.current && !aiMenuRef.current.contains(e.target as Node)) setShowAiMenu(false);
      if (showShare && shareRef.current && !shareRef.current.contains(e.target as Node)) setShowShare(false);
      if (showVersions && versionsRef.current && !versionsRef.current.contains(e.target as Node)) setShowVersions(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showNotesList, showFontPicker, showColorPicker, showEmoji, showFontSize, showAiMenu, showShare, showVersions]);

  const handleManualSave = useCallback(() => {
    if (!activeNote || !editor) return;
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    const content = editor.getHTML();
    updateNote(activeNote.id, title, content, activeNote.tags);
    saveVersion(activeNote.id, title, content, false);
    setAutoSaveStatus('saved');
  }, [activeNote, editor, title, updateNote, saveVersion]);

  // Keyboard: Ctrl+F for search
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target instanceof HTMLElement ? e.target : null;
      const isCodeEditorTarget = Boolean(target?.closest('.cm-editor, .cm-search'));

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        if (isCodeEditorTarget) {
          return;
        }
        e.preventDefault();
        handleManualSave();
        return;
      }

      if (isCodeEditorTarget) {
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setShowSearch((s) => !s);
      }
      if (e.key === 'Escape') {
        setShowSearch(false);
        setShowSlash(false);
        setShowNotesList(false);
        setShowAiMenu(false);
        setShowShare(false);
        setShowVersions(false);
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [handleManualSave]);

  useEffect(() => { return () => { if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current); }; }, []);

  const resetSpellState = useCallback(() => {
    setSpellErrors([]);
    setSpellLang(null);
    setSpellScope(null);
  }, []);

  useEffect(() => {
    setShowVersions(false);
    resetSpellState();
  }, [activeNote?.id, resetSpellState]);


  const scheduleAutoSave = useCallback((htmlContent: string) => {
    if (!activeNote) return;
    setAutoSaveStatus('idle');
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    autoSaveTimer.current = setTimeout(async () => {
      setAutoSaveStatus('saving');
      try {
        await updateNote(activeNote.id, title, htmlContent, activeNote.tags);
        await saveVersion(activeNote.id, title, htmlContent, true);
        setAutoSaveStatus('saved');
      } catch { setAutoSaveStatus('idle'); }
    }, 2000);
  }, [activeNote, title, updateNote, saveVersion]);

  // Keep ref in sync with latest scheduleAutoSave
  useEffect(() => {
    autoSaveRef.current = scheduleAutoSave;
  }, [scheduleAutoSave]);

  useEffect(() => {
    const handleSaveRequest = () => {
      handleManualSave();
    };

    window.addEventListener(NOTE_SAVE_EVENT, handleSaveRequest);
    return () => window.removeEventListener(NOTE_SAVE_EVENT, handleSaveRequest);
  }, [handleManualSave]);

  const noteAiSelection = editor
    ? {
      from: editor.state.selection.from,
      to: editor.state.selection.to,
    }
    : null;

  const noteAiHasSelection = Boolean(
    editor
    && noteAiSelection
    && noteAiSelection.from !== noteAiSelection.to,
  );
  const noteIsPrivacySensitive = Boolean(activeNote?.privacy_flag);

  const noteAiSourceText = editor
    ? (
      noteAiHasSelection
        ? editor.state.doc.textBetween(noteAiSelection!.from, noteAiSelection!.to, '\n\n')
        : editor.getText()
    ).trim()
    : '';

  const handleRunAiAction = useCallback(async (action: (typeof NOTE_AI_ACTIONS)[number]['id']) => {
    if (!editor || !canUseAiTask(aiReadiness, 'compose', { sensitive: noteIsPrivacySensitive })) return;
    const selection = editor.state.selection;
    const hasSelection = selection.from !== selection.to;
    const sourceText = (
      hasSelection
        ? editor.state.doc.textBetween(selection.from, selection.to, '\n\n')
        : editor.getText()
    ).trim();

    if (!sourceText) {
      await showAlert({
        title: t('labels.ai', 'AI'),
        message: t('notes.ai.empty', 'There is no text to transform yet.'),
      });
      return;
    }

    try {
      setAiBusyAction(action);
      const result = await invoke<string>('compose_ai_transform', {
        action,
        content: sourceText,
        privacySensitive: noteIsPrivacySensitive,
      });

      if (hasSelection) {
        editor
          .chain()
          .focus()
          .setTextSelection({ from: selection.from, to: selection.to })
          .insertContent(result)
          .run();
      } else {
        const docSize = editor.state.doc.content.size;
        editor
          .chain()
          .focus()
          .setTextSelection({ from: 1, to: docSize })
          .insertContent(result)
          .run();
      }

      useAiSessionStats.getState().recordAction(
        aiReadiness.routeKind,
        noteIsPrivacySensitive,
      );
      setShowAiMenu(false);
    } catch (error) {
      console.error('[NoteEditor] compose_ai_transform failed:', error);
      await showAlert({
        title: t('labels.ai', 'AI'),
        message: t('messages.ai_action_failed', 'AI action failed. Check provider settings and try again.'),
      });
    } finally {
      setAiBusyAction(null);
    }
  }, [aiReadiness, editor, noteIsPrivacySensitive, showAlert, t]);

  const formatVersionTimestamp = useCallback((value: string) => {
    try {
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) {
        return value;
      }

      return new Intl.DateTimeFormat(undefined, {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }).format(date);
    } catch {
      return value;
    }
  }, []);

  const getVersionPreview = useCallback((content: string) => {
    const plain = content
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (!plain) {
      return t('notes.empty_note', 'Empty note');
    }

    return plain.length > 96
      ? `${plain.slice(0, 96).trimEnd()}...`
      : plain;
  }, [t]);

  const handleRestoreVersion = useCallback(async (versionId: string) => {
    if (!activeNote) return;

    const confirmed = await showConfirm({
      title: t('notes.restore', 'RESTORE'),
      message: t(
        'notes.restore_version_confirm',
        'Restore this saved version? Current content will be replaced.',
      ),
      confirmLabel: t('notes.restore', 'RESTORE'),
      dangerous: true,
    });

    if (!confirmed) return;

    await restoreVersion(activeNote.id, versionId);
    setAutoSaveStatus('saved');
    await showAlert({
      title: t('notes.restore', 'RESTORE'),
      message: t('notes.version_restored', 'VERSION RESTORED'),
    });
    setShowVersions(false);
  }, [activeNote, restoreVersion, showAlert, showConfirm, t]);

  const handleExit = useCallback(() => {
    if (activeNote && editor) {
      if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
      updateNote(activeNote.id, title, editor.getHTML(), activeNote.tags);
    }
    deselectNote();
  }, [activeNote, editor, title, updateNote, deselectNote]);

  const handleSwitchNote = useCallback((id: string) => {
    if (activeNote && editor) updateNote(activeNote.id, title, editor.getHTML(), activeNote.tags);
    selectNote(id);
    setShowNotesList(false);
    setShowVersions(false);
  }, [activeNote, editor, title, updateNote, selectNote]);

  const handleCreateNew = useCallback(() => {
    if (activeNote && editor) updateNote(activeNote.id, title, editor.getHTML(), activeNote.tags);
    createNote(t('notes.untitled', 'UNTITLED'));
    setShowNotesList(false);
    setShowVersions(false);
  }, [activeNote, editor, title, updateNote, createNote, t]);

  const handleDelete = useCallback(async () => {
    if (!activeNote) return;

    const confirmed = await showConfirm({
      title: t('actions.delete', 'DELETE'),
      message: t('notes.confirm_delete', 'DELETE THIS NOTE?'),
      confirmLabel: t('actions.delete', 'DELETE'),
      dangerous: true,
    });

    if (!confirmed) return;

    await deleteNote(activeNote.id);
  }, [activeNote, deleteNote, showConfirm, t]);

  // Insert clip content
  const insertClipContent = useCallback(async (clip: { id: string; content: string; content_type: string }) => {
    if (!editor) return;
    if (clip.content_type === 'image') {
      try {
        const hasEdited = await invoke<boolean>('has_edited_image', { id: clip.id }).catch(() => false);
        const src = await invoke<string>(hasEdited ? 'get_image_edited' : 'get_image_original', { id: clip.id })
          .catch(async () => invoke<string>('get_image_thumbnail', { id: clip.id }));
        editor.chain().focus().setImage({ src }).run();
      } catch (e) { console.error('[NoteEditor] insert image:', e); }
    } else if (clip.content_type === 'code') {
      const language = detectCodeLanguage(clip.content);
      editor.chain().focus().insertContent([
        {
          type: 'codeBlock',
          attrs: language ? { language } : {},
          content: [{ type: 'text', text: clip.content }],
        },
        { type: 'paragraph' },
      ]).run();
    } else {
      editor.chain().focus().insertContent(clip.content + '\n').run();
    }
  }, [editor]);

  // Register insertClipContent into noteStore so BufferMatrix can call it
  useEffect(() => {
    if (editor && activeNote) {
      registerEditorInsert(insertClipContent);
    }
    return () => { unregisterEditorInsert(); };
  }, [editor, activeNote, insertClipContent, registerEditorInsert, unregisterEditorInsert]);

  // ── Drop zone: handle drag-and-drop from BufferMatrix ──
  useEffect(() => {
    const el = editorBodyRef.current;
    if (!el || !editor) return;

    const onMouseUp = async (e: MouseEvent) => {
      const store = useDragClipStore.getState();
      if (!store.isDragging) return;

      const rect = el.getBoundingClientRect();
      if (
        e.clientX < rect.left || e.clientX > rect.right ||
        e.clientY < rect.top || e.clientY > rect.bottom
      ) return;

      const clips = store.endDrag();
      if (clips.length === 0) return;

      // Move cursor to drop position using ProseMirror posAtCoords
      const pos = editor.view.posAtCoords({ left: e.clientX, top: e.clientY });
      if (pos) {
        editor.commands.focus();
        editor.chain().setTextSelection(pos.pos).run();
      } else {
        // Fallback: focus at end
        editor.commands.focus('end');
      }

      for (const clip of clips) {
        await insertClipContent(clip);
      }
    };

    el.addEventListener('mouseup', onMouseUp);
    return () => el.removeEventListener('mouseup', onMouseUp);
  }, [editor, insertClipContent]);

  const handleInsertSelected = useCallback(async () => {
    if (!editor || selectedClipIds.size === 0) return;
    for (const clip of clips.filter(c => selectedClipIds.has(c.id))) {
      await insertClipContent(clip);
    }
    clearSelection();
  }, [editor, selectedClipIds, clips, insertClipContent, clearSelection]);

  // Font family
  const handleSetFont = useCallback((fontName: string) => {
    if (!editor) return;
    try {
      editor.chain().focus().setFontFamily(fontName).run();
    } catch (e) {
      console.error('[NoteEditor] setFontFamily failed:', e);
    }
    setShowFontPicker(false);
  }, [editor]);

  // Font size
  const handleSetFontSize = useCallback((size: string) => {
    if (!editor) return;
    try {
      editor.chain().focus().setFontSize(size).run();
    } catch (e) {
      console.error('[NoteEditor] setFontSize failed:', e);
    }
    setShowFontSize(false);
  }, [editor]);


  // Color
  const handleSetColor = useCallback((color: string) => {
    if (!editor) return;
    editor.chain().focus().setColor(color).run();
    setShowColorPicker(false);
  }, [editor]);

  const handleToggleCodeBlock = useCallback(() => {
    if (!editor) return;

    if (editor.isActive('codeBlock')) {
      editor.chain().focus().toggleCodeBlock().run();
      return;
    }

    const selection = editor.state.selection;
    const selectedText = editor.state.doc.textBetween(selection.from, selection.to, '\n');
    const fallbackText = selection.$from.parent.textContent;
    const suggestedLanguage = detectCodeLanguage((selectedText || fallbackText || '').trim());

    if (suggestedLanguage) {
      editor.chain().focus().toggleCodeBlock({ language: suggestedLanguage }).run();
    } else {
      editor.chain().focus().toggleCodeBlock().run();
    }
  }, [editor]);

  // Table
  const handleInsertTable = useCallback(() => {
    editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
  }, [editor]);

  const handleInsertImage = useCallback(async () => {
    if (!editor) return;
    const url = await showPrompt({
      title: t('tooltips.image', 'Image'),
      message: t('dialogs.image_url', 'Image URL:'),
      inputType: 'url',
      inputMode: 'url',
      confirmLabel: t('actions.apply', 'APPLY'),
    });
    if (url) {
      editor.chain().focus().setImage({ src: url }).run();
    }
  }, [editor, showPrompt, t]);

  // YouTube
  const handleInsertYoutube = useCallback(() => {
    void (async () => {
      const url = await showPrompt({
        title: t('tooltips.youtube', 'YouTube'),
        message: t('dialogs.youtube_url', 'YouTube URL:'),
        inputType: 'url',
        inputMode: 'url',
        confirmLabel: t('actions.apply', 'APPLY'),
      });
      if (url && editor) {
        editor.chain().focus().setYoutubeVideo({ src: url, width: 640, height: 360 }).run();
      }
    })();
  }, [editor, showPrompt, t]);

  // Mermaid — insert as code block with mermaid language class
  const handleInsertMermaid = useCallback(() => {
    if (!editor) return;
    editor.chain().focus().insertContent([
      {
        type: 'codeBlock',
        attrs: { language: 'mermaid' },
        content: [{
          type: 'text',
          text: 'graph TD\n  A[Start] --> B{Decision}\n  B -->|Yes| C[OK]\n  B -->|No| D[End]',
        }],
      },
      { type: 'paragraph' },
    ]).run();
  }, [editor]);

  // Math (KaTeX) — insert as code block with math language class
  const handleInsertMath = useCallback(() => {
    if (!editor) return;
    editor.chain().focus().insertContent([
      {
        type: 'codeBlock',
        attrs: { language: 'math' },
        content: [{ type: 'text', text: 'E = mc^2' }],
      },
      { type: 'paragraph' },
    ]).run();
  }, [editor]);

  // Emoji
  const handleInsertEmoji = useCallback((emoji: string) => {
    if (!editor) return;
    editor.chain().focus().insertContent(emoji).run();
    setShowEmoji(false);
  }, [editor]);

  // Slash command execution
  const handleSlashCommand = useCallback((command: string) => {
    if (!editor) return;
    // Delete the /... text
    const { from } = editor.state.selection;
    const text = editor.state.doc.textBetween(Math.max(0, from - 20), from);
    const match = text.match(/\/([a-zA-Z0-9]*)$/);
    if (match) {
      editor.chain().focus()
        .deleteRange({ from: from - match[0].length, to: from })
        .run();
    }
    setShowSlash(false);

    switch (command) {
      case 'heading1': editor.chain().focus().toggleHeading({ level: 1 }).run(); break;
      case 'heading2': editor.chain().focus().toggleHeading({ level: 2 }).run(); break;
      case 'heading3': editor.chain().focus().toggleHeading({ level: 3 }).run(); break;
      case 'bulletList': editor.chain().focus().toggleBulletList().run(); break;
      case 'orderedList': editor.chain().focus().toggleOrderedList().run(); break;
      case 'taskList': editor.chain().focus().toggleTaskList().run(); break;
      case 'blockquote': editor.chain().focus().toggleBlockquote().run(); break;
      case 'codeBlock': handleToggleCodeBlock(); break;
      case 'hr': editor.chain().focus().setHorizontalRule().run(); break;
      case 'table': handleInsertTable(); break;
      case 'image':
        void handleInsertImage();
        break;
      case 'youtube': handleInsertYoutube(); break;
      case 'mermaid': handleInsertMermaid(); break;
      case 'math': handleInsertMath(); break;
    }
  }, [editor, handleInsertImage, handleInsertMath, handleInsertMermaid, handleInsertTable, handleInsertYoutube, handleToggleCodeBlock]);

  // Search & Replace
  const handleSearchNext = useCallback(() => {
    if (!editor || !searchText) return;
    const match = findNextTextMatch(editor.state.doc, searchText, editor.state.selection.to);
    if (!match) return;

    editor.chain().focus().setTextSelection({ from: match.from, to: match.to }).scrollIntoView().run();
  }, [editor, searchText]);

  const handleReplaceNext = useCallback(() => {
    if (!editor || !searchText) return;
    const match = findNextTextMatch(editor.state.doc, searchText, editor.state.selection.to);
    if (!match) return;

    const tr = editor.state.tr.insertText(replaceText, match.from, match.to);
    tr.setSelection(TextSelection.create(tr.doc, match.from, match.from + replaceText.length));
    editor.view.dispatch(tr);
    editor.commands.focus();
    scheduleAutoSave(editor.getHTML());
  }, [editor, searchText, replaceText, scheduleAutoSave]);

  const handleReplaceAll = useCallback(() => {
    if (!editor || !searchText) return;
    const matches = findTextMatches(editor.state.doc, searchText);
    if (matches.length === 0) return;

    const tr = editor.state.tr;
    for (let index = matches.length - 1; index >= 0; index -= 1) {
      const match = matches[index];
      tr.insertText(replaceText, match.from, match.to);
    }

    const firstMatch = matches[0];
    tr.setSelection(TextSelection.create(tr.doc, firstMatch.from, firstMatch.from + replaceText.length));
    editor.view.dispatch(tr);
    editor.commands.focus();
    scheduleAutoSave(editor.getHTML());
  }, [editor, searchText, replaceText, scheduleAutoSave]);

  const handleTitleChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setTitle(e.target.value);
    if (activeNote && editor) scheduleAutoSave(editor.getHTML());
  }, [activeNote, editor, scheduleAutoSave]);

  // Filtered slash commands
  const filteredSlash = useMemo(() => {
    if (!slashFilter) return SLASH_COMMANDS;
    return SLASH_COMMANDS.filter(c =>
      getSlashCommandLabel(c.command).toLowerCase().includes(slashFilter) ||
      c.command.toLowerCase().includes(slashFilter)
    );
  }, [getSlashCommandLabel, slashFilter]);

  // Word count
  const wordCount = editor?.getText().trim().split(/\s+/).filter(Boolean).length ?? 0;
  const noteTextScope = editor ? getNoteTextScope(editor) : { scope: 'none' as const, text: '', range: null };
  const activeTextScope = spellScope ?? noteTextScope.scope;
  const activeScopeLabel = activeTextScope === 'selection'
    ? t('notes.selection_scope', 'SELECTION')
    : t('notes.note_scope', 'NOTE');

  const handleApplyNoteTextTransform = useCallback(async (transform: (text: string) => string | Promise<string>) => {
    if (!editor) return;

    const scope = getNoteTextScope(editor);
    if (scope.scope === 'none') return;

    const changed = await applyNoteTextTransform(editor, transform, scope.range);
    if (!changed) return;

    resetSpellState();
    scheduleAutoSave(editor.getHTML());
  }, [editor, resetSpellState, scheduleAutoSave]);

  const handleCleanText = useCallback(() => {
    void handleApplyNoteTextTransform((text) => cleanNoteText(text));
  }, [handleApplyNoteTextTransform]);

  const handleUppercaseText = useCallback(() => {
    void handleApplyNoteTextTransform((text) => text.toLocaleUpperCase());
  }, [handleApplyNoteTextTransform]);

  const handleLowercaseText = useCallback(() => {
    void handleApplyNoteTextTransform((text) => text.toLocaleLowerCase());
  }, [handleApplyNoteTextTransform]);

  const handleFormatText = useCallback(() => {
    void handleApplyNoteTextTransform((text) => autoFormatNoteText(text));
  }, [handleApplyNoteTextTransform]);

  const handleSpellCheck = useCallback(async () => {
    if (!editor || isCheckingSpelling) return;

    const scope = getNoteTextScope(editor);
    if (scope.scope === 'none') {
      resetSpellState();
      return;
    }

    setIsCheckingSpelling(true);
    try {
      const lang = detectLang(scope.text);
      const errors = await checkText(scope.text, lang);
      setSpellLang(lang);
      setSpellScope(scope.scope);
      setSpellErrors(errors);
    } catch (error) {
      console.error('[NoteEditor] spellcheck failed:', error);
      await showAlert({
        title: t('notes.spell_check', 'SPELL'),
        message: t('messages.spell_check_failed', 'Spell check failed. Make sure local dictionaries are available and try again.'),
      });
    } finally {
      setIsCheckingSpelling(false);
    }
  }, [editor, isCheckingSpelling, resetSpellState, showAlert, t]);

  const handleFixSpelling = useCallback(async () => {
    if (!editor || !spellLang || isFixingSpelling) return;

    const scope = getNoteTextScope(editor);
    if (scope.scope === 'none') {
      resetSpellState();
      return;
    }

    setIsFixingSpelling(true);
    try {
      const changed = await applyNoteTextTransform(editor, (text) => fixAll(text, spellLang), scope.range);
      if (changed) {
        scheduleAutoSave(editor.getHTML());
      }
      resetSpellState();
    } catch (error) {
      console.error('[NoteEditor] fix spelling failed:', error);
      await showAlert({
        title: t('notes.fix_all', 'FIX ALL'),
        message: t('messages.spell_fix_failed', 'Could not fix spelling in this note.'),
      });
    } finally {
      setIsFixingSpelling(false);
    }
  }, [editor, isFixingSpelling, resetSpellState, scheduleAutoSave, showAlert, spellLang, t]);

  if (!activeNote) return null;

  return (
    <div className="cn-notes-view">
      {/* ── HEADER ── */}
      <div className="cn-note-editor__header">
        <div className="cn-note-editor__header-left">
          <button className="cn-note-editor__back-btn" onClick={handleExit} title={t('tooltips.back')}>
            <IconArrowLeft size={16} />
          </button>

          <div ref={notesListRef} className="cn-note-editor__popup-anchor">
            <button
              className={`cn-note-editor__notes-btn${showNotesList ? ' cn-note-editor__notes-btn--active' : ''}`}
              onClick={() => {
                setShowNotesList((prev) => !prev);
                setShowAiMenu(false);
                setShowShare(false);
                setShowVersions(false);
              }}
            >
              <IconNotes size={13} />
              <span>{t('labels.notes')}</span>
              <IconChevronDown size={11} />
            </button>
            {showNotesList && (
              <div className="cn-note-editor__notes-popup" style={notesPopupStyle}>
                <div className="cn-note-editor__notes-popup-header">
                  <span>{t('labels.notes')} ({notes.length})</span>
                  <button onClick={handleCreateNew}><IconPlus size={12} /> {t('actions.new_note')}</button>
                </div>
                <div className="cn-note-editor__notes-popup-list">
                  {notes.map((n) => (
                    <button
                      key={n.id}
                      className={`cn-note-editor__notes-popup-item${n.id === activeNote.id ? ' cn-note-editor__notes-popup-item--active' : ''}`}
                      onClick={() => handleSwitchNote(n.id)}
                    >
                      <span>{n.title || t('notes.untitled', 'UNTITLED')}</span>
                      {n.is_pinned && <IconPin size={10} />}
                      {n.is_favorite && <IconStar size={10} />}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <input
            className="cn-note-editor__title-input"
            type="text"
            value={title}
            onChange={handleTitleChange}
            placeholder={t('actions.untitled')}
          />
        </div>

        <div className="cn-note-editor__header-right">
          {selectedClipIds.size > 0 && (
            <button className="cn-note-editor__insert-btn" onClick={handleInsertSelected}>
              <IconPlus size={14} />
              <span>{t('notes.insert_selected', { count: selectedClipIds.size, defaultValue: `INSERT ${selectedClipIds.size}` })}</span>
            </button>
          )}
          <div ref={aiMenuRef} className="cn-note-editor__popup-anchor">
            {aiReadiness.mode !== 'no_ai' && (
              <>
                <button
                  className={`cn-note-editor__hdr-btn${showAiMenu ? ' cn-note-editor__hdr-btn--active' : ''}`}
                  onClick={() => {
                    setShowAiMenu((prev) => !prev);
                    setShowNotesList(false);
                    setShowShare(false);
                    setShowVersions(false);
                  }}
                  title={t('tooltips.ai')}
                >
                  <IconSparkles size={14} />
                </button>
                {showAiMenu && (
                  <div className="cn-note-editor__ai-menu" style={aiMenuStyle}>
                    <div className="cn-note-editor__ai-header">
                      <span>{t('labels.ai', 'AI')}</span>
                      {(() => {
                        const fs = getFeatureStatus(aiReadiness, 'compose');
                        const actionable = !fs.available && fs.actionRoute;
                        return (
                          <span
                            className={`cn-note-editor__ai-badge${aiReadiness.canUseAnyAi ? '' : ' cn-note-editor__ai-badge--danger'}${actionable ? ' cn-note-editor__ai-badge--actionable' : ''}`}
                            title={fs.actionKey ? t(fs.actionKey) : undefined}
                            onClick={actionable ? navigateToAiSetup : undefined}
                            style={actionable ? { cursor: 'pointer', textDecoration: 'underline' } : undefined}
                          >
                            {fs.badge} {t(aiReadiness.canUseAnyAi ? localAiModeLabelKey(aiReadiness.mode) : 'settings.ai.status_needs_setup')}
                          </span>
                        );
                      })()}
                    </div>
                    <div className="cn-note-editor__ai-note">
                      {t(
                        noteAiHasSelection ? 'notes.ai.uses_selection' : 'notes.ai.uses_document',
                        noteAiHasSelection
                          ? 'AI will transform the current selection.'
                          : 'AI will transform the whole note.',
                      )}
                    </div>
                    {!canUseAiTask(aiReadiness, 'compose') && (
                      <div className="cn-note-editor__ai-note">
                        {t('notes.ai.needs_setup', 'Configure AI in Settings to enable note transformations.')}
                      </div>
                    )}
                    {noteAiSourceText.length === 0 && (
                      <div className="cn-note-editor__ai-note">
                        {t('notes.ai.empty', 'There is no text to transform yet.')}
                      </div>
                    )}
                    <div className="cn-note-editor__ai-actions">
                      {NOTE_AI_ACTIONS.map((action) => (
                        <button
                          key={action.id}
                          className="cn-note-editor__ai-action"
                          onClick={() => void handleRunAiAction(action.id)}
                          disabled={!canUseAiTask(aiReadiness, 'compose') || aiBusyAction !== null || noteAiSourceText.length === 0}
                        >
                          <span>{t(action.labelKey, action.defaultLabel)}</span>
                          {aiBusyAction === action.id && <span>{t('status.loading', 'LOADING...')}</span>}
                        </button>
                      ))}
                    </div>
                    <div className="cn-note-editor__ai-section-label">
                      {t('compose.ai_actions.translate', 'TRANSLATE')}
                    </div>
                    <div className="cn-note-editor__ai-actions cn-note-editor__ai-actions--translate">
                      {TRANSLATE_LANGUAGES.map((lang) => (
                        <button
                          key={lang.code}
                          className="cn-note-editor__ai-action"
                          onClick={() => void handleRunAiAction(`translate:${lang.code}`)}
                          disabled={!canUseAiTask(aiReadiness, 'compose') || aiBusyAction !== null || noteAiSourceText.length === 0}
                        >
                          <span>{lang.flag} {t(lang.labelKey, lang.defaultLabel)}</span>
                          {aiBusyAction === `translate:${lang.code}` && <span>{t('status.loading', 'LOADING...')}</span>}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
          <button className="cn-note-editor__hdr-btn" onClick={() => setShowSearch(s => !s)} title={t('tooltips.find')}>
            <IconSearch size={14} />
          </button>
          <button className="cn-note-editor__hdr-btn" onClick={handleManualSave} title={t('tooltips.save')}>
            <IconSave size={14} />
          </button>
          <div ref={versionsRef} className="cn-note-editor__popup-anchor">
            <button
              className={`cn-note-editor__hdr-btn cn-note-editor__hdr-btn--wide${showVersions ? ' cn-note-editor__hdr-btn--active' : ''}`}
              onClick={() => {
                setShowVersions((prev) => !prev);
                setShowAiMenu(false);
                setShowShare(false);
                setShowNotesList(false);
              }}
              title={t('tooltips.version_history', 'Version history')}
            >
              <IconClock size={14} />
              <span>{t('notes.versions', 'VERSIONS')}</span>
              <span className="cn-note-editor__hdr-count">{versions.length}</span>
            </button>
            {showVersions && (
              <div className="cn-note-editor__versions-popup" style={versionsPopupStyle}>
                <div className="cn-note-editor__versions-popup-header">
                  <span>{t('notes.versions', 'VERSIONS')} ({versions.length})</span>
                  <button onClick={handleManualSave}>
                    <IconSave size={12} /> {t('notes.manual_save', 'SAVE VERSION')}
                  </button>
                </div>
                <div className="cn-note-editor__versions-popup-list">
                  {versions.length === 0 ? (
                    <div className="cn-note-editor__versions-empty">
                      {t('notes.no_versions_yet', 'NO SAVED VERSIONS YET')}
                    </div>
                  ) : (
                    versions.map((version) => (
                      <div key={version.id} className="cn-note-editor__version-item">
                        <div className="cn-note-editor__version-main">
                          <div className="cn-note-editor__version-meta">
                            <span className={`cn-note-editor__version-badge${version.is_auto ? '' : ' cn-note-editor__version-badge--manual'}`}>
                              {version.is_auto
                                ? t('notes.auto_saved', 'AUTO')
                                : t('notes.manual_version', 'MANUAL')}
                            </span>
                            <span className="cn-note-editor__version-date">
                              {formatVersionTimestamp(version.created_at)}
                            </span>
                          </div>
                          <div className="cn-note-editor__version-title">
                            {version.title || t('notes.untitled', 'UNTITLED')}
                          </div>
                          <div className="cn-note-editor__version-preview">
                            {getVersionPreview(version.content)}
                          </div>
                        </div>
                        <button
                          className="cn-note-editor__version-restore"
                          onClick={() => void handleRestoreVersion(version.id)}
                        >
                          <IconRotate size={12} />
                          <span>{t('notes.restore', 'RESTORE')}</span>
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Share dropdown */}
          <div ref={shareRef} className="cn-note-editor__popup-anchor">
            <button
              className={`cn-note-editor__hdr-btn${showShare ? ' cn-note-editor__hdr-btn--active' : ''}`}
              onClick={() => {
                setShowShare((prev) => !prev);
                setShowAiMenu(false);
                setShowNotesList(false);
                setShowVersions(false);
              }}
              title={t('notes.share', 'Share')}
            >
              <IconShare2 size={14} />
            </button>
            {showShare && (
              <div className="cn-note-editor__share-menu" style={shareMenuStyle}>
                <button
                  className="cn-note-editor__share-item"
                  onClick={() => {
                    if (!editor) return;
                    const text = editor.getText();
                    const subject = encodeURIComponent(title || t('notes.file_name', 'Note'));
                    const body = encodeURIComponent(text.slice(0, 2000));
                    window.open(`mailto:?subject=${subject}&body
=${body}`);
                    setShowShare(false);
                  }}
                >
                  <IconMail size={12} /> {t('notes.share_email', 'EMAIL')}
                </button>
                <div className="cn-note-editor__share-divider" />
                <button
                  className="cn-note-editor__share-item"
                  onClick={async () => {
                    if (!editor) return;
                    const md = `# ${title || t('notes.untitled', 'UNTITLED')}\n\n` + editor.getText();
                    await navigator.clipboard.writeText(md);
                    setShowShare(false);
                  }}
                >
                  <IconDownload size={12} /> {t('notes.copy_as_markdown', 'COPY AS MARKDOWN')}
                </button>
                <button
                  className="cn-note-editor__share-item"
                  onClick={async () => {
                    if (!editor) return;
                    await navigator.clipboard.writeText(editor.getText());
                    setShowShare(false);
                  }}
                >
                  <IconDownload size={12} /> {t('notes.copy_as_text', 'COPY AS TEXT')}
                </button>
                <div className="cn-note-editor__share-divider" />
                <button
                  className="cn-note-editor__share-item"
                  onClick={() => {
                    if (!editor) return;
                    const md = `# ${title || t('notes.untitled', 'UNTITLED')}\n\n` + editor.getText();
                    const blob = new Blob([md], { type: 'text/markdown' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `${title || t('notes.file_name', 'note')}.md`;
                    a.click();
                    URL.revokeObjectURL(url);
                    setShowShare(false);
                  }}
                >
                  <IconDownload size={12} /> {t('notes.save_md', 'SAVE .MD')}
                </button>
                <button
                  className="cn-note-editor__share-item"
                  onClick={() => {
                    if (!editor) return;
                    const html = buildNoteExportHtml(title || t('notes.file_name', 'Note'), editor.getHTML());
                    const blob = new Blob([html], { type: 'text/html' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `${title || t('notes.file_name', 'note')}.html`;
                    a.click();
                    URL.revokeObjectURL(url);
                    setShowShare(false);
                  }}
                >
                  <IconDownload size={12} /> {t('notes.save_html', 'SAVE .HTML')}
                </button>
              </div>
            )}
          </div>

          <button className={`cn-note-editor__hdr-btn${activeNote.is_favorite ? ' cn-note-editor__hdr-btn--active' : ''}`} onClick={() => toggleFavorite(activeNote.id)} title={t('tooltips.favorite')}>
            <IconStar size={14} />
          </button>
          <button className={`cn-note-editor__hdr-btn${activeNote.is_pinned ? ' cn-note-editor__hdr-btn--active' : ''}`} onClick={() => togglePinned(activeNote.id)} title={t('tooltips.pin')}>
            <IconPin size={14} />
          </button>
          <button className="cn-note-editor__hdr-btn cn-note-editor__hdr-btn--danger" onClick={handleDelete} title={t('tooltips.delete')}>
            <IconDelete size={14} />
          </button>
        </div>
      </div>

      {/* ── SEARCH & REPLACE BAR ── */}
      {showSearch && (
        <div className="cn-note-editor__search-bar">
          <div className="cn-note-editor__search-row">
            <IconSearch size={13} />
            <input
              className="cn-note-editor__search-input"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder={t('actions.find')}
              autoFocus
              onKeyDown={(e) => { if (e.key === 'Enter') handleSearchNext(); }}
            />
            <button className="cn-note-editor__search-btn" onClick={handleSearchNext}>{t('actions.find')}</button>
          </div>
          <div className="cn-note-editor__search-row">
            <IconReplace size={13} />
            <input
              className="cn-note-editor__search-input"
              value={replaceText}
              onChange={(e) => setReplaceText(e.target.value)}
              placeholder={t('actions.replace')}
              onKeyDown={(e) => { if (e.key === 'Enter') handleReplaceNext(); }}
            />
            <button className="cn-note-editor__search-btn" onClick={handleReplaceNext}>{t('actions.replace_one')}</button>
            <button className="cn-note-editor__search-btn" onClick={handleReplaceAll}>{t('actions.replace_all')}</button>
            <button className="cn-note-editor__search-close" onClick={() => setShowSearch(false)}>
              <IconClose size={12} />
            </button>
          </div>

        </div>
      )}

      {/* ── TOOLBAR ── */}
      {editor && (
        <div className="cn-note-editor__toolbar">
          <div className="cn-note-editor__toolbar-row">
            <div className="cn-note-editor__toolbar-group cn-note-editor__toolbar-group--compact">
              <button className="cn-note-editor__tb" onClick={() => editor.chain().focus().undo().run()} title={t('tooltips.undo')}><IconUndo size={14} /></button>
              <button className="cn-note-editor__tb" onClick={() => editor.chain().focus().redo().run()} title={t('tooltips.redo')}><IconRedo size={14} /></button>
            </div>

            <div className="cn-note-editor__toolbar-group cn-note-editor__toolbar-group--compact">
              <button className={`cn-note-editor__tb${editor.isActive('heading', { level: 1 }) ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()} title={t('tooltips.h1')}><IconHeading1 size={14} /></button>
              <button className={`cn-note-editor__tb${editor.isActive('heading', { level: 2 }) ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} title={t('tooltips.h2')}><IconHeading2 size={14} /></button>
              <button className={`cn-note-editor__tb${editor.isActive('heading', { level: 3 }) ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()} title={t('tooltips.h3')}><IconHeading3 size={14} /></button>
            </div>

            <div className="cn-note-editor__toolbar-group">
              <button className={`cn-note-editor__tb${editor.isActive('bold') ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().toggleBold().run()} title={t('tooltips.bold')}><IconBold size={14} /></button>
              <button className={`cn-note-editor__tb${editor.isActive('italic') ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().toggleItalic().run()} title={t('tooltips.italic')}><IconItalic size={14} /></button>
              <button className={`cn-note-editor__tb${editor.isActive('underline') ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().toggleUnderline().run()} title={t('tooltips.underline')}><IconUnderline size={14} /></button>
              <button className={`cn-note-editor__tb${editor.isActive('strike') ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().toggleStrike().run()} title={t('tooltips.strike')}><IconStrikethrough size={14} /></button>
              <button className={`cn-note-editor__tb${editor.isActive('highlight') ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().toggleHighlight().run()} title={t('tooltips.highlight')}><IconHighlighter size={14} /></button>
              <button className={`cn-note-editor__tb${editor.isActive('superscript') ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().toggleSuperscript().run()} title={t('tooltips.superscript')}><IconSuperscript size={14} /></button>
              <button className={`cn-note-editor__tb${editor.isActive('subscript') ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().toggleSubscript().run()} title={t('tooltips.subscript')}><IconSubscript size={14} /></button>
              <button className={`cn-note-editor__tb${editor.isActive('code') ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().toggleCode().run()} title={t('tooltips.code')}><IconCode2 size={14} /></button>
            </div>

            <div className="cn-note-editor__toolbar-group cn-note-editor__toolbar-group--compact">
              <button className={`cn-note-editor__tb${editor.isActive('bulletList') ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().toggleBulletList().run()} title={t('tooltips.bullet_list')}><IconListIcon size={14} /></button>
              <button className={`cn-note-editor__tb${editor.isActive('orderedList') ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().toggleOrderedList().run()} title={t('tooltips.numbered_list')}><IconListOrdered size={14} /></button>
              <button className={`cn-note-editor__tb${editor.isActive('taskList') ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().toggleTaskList().run()} title={t('tooltips.task_list')}><IconCheckSquare size={14} /></button>
            </div>
          </div>

          <div className="cn-note-editor__toolbar-row">
            <div className="cn-note-editor__toolbar-group cn-note-editor__toolbar-group--wide">
              <div ref={colorPickerRef} className="cn-note-editor__popup-anchor">
                <button className={`cn-note-editor__tb${showColorPicker ? ' cn-note-editor__tb--active' : ''}`} onClick={() => { setShowColorPicker(!showColorPicker); setShowFontPicker(false); setShowEmoji(false); setShowFontSize(false); }} title={t('tooltips.text_color')}>
                  <IconPalette size={14} />
                </button>
                {showColorPicker && (
                  <div className="cn-note-editor__color-popup" style={colorPopupStyle}>
                    <div className="cn-note-editor__color-grid">
                      {COLOR_PALETTE.map((c) => (
                        <button
                          key={c}
                          className="cn-note-editor__color-swatch"
                          style={{ background: c }}
                          onClick={() => handleSetColor(c)}
                          title={c}
                        />
                      ))}
                    </div>
                    <button className="cn-note-editor__color-reset" onClick={() => { editor.chain().focus().unsetColor().run(); setShowColorPicker(false); }}>
                      {t('editor.reset_color', 'Reset color')}
                    </button>
                  </div>
                )}
              </div>

              <div ref={fontPickerRef} className="cn-note-editor__popup-anchor">
                <button className={`cn-note-editor__tb cn-note-editor__tb--wide${showFontPicker ? ' cn-note-editor__tb--active' : ''}`} onClick={() => { setShowFontPicker(!showFontPicker); setShowColorPicker(false); setShowEmoji(false); setShowFontSize(false); }} title={t('tooltips.font')}>
                  <span className="cn-note-editor__tb-label">{currentFont ? currentFont.split(',')[0].replace(/'/g, '') : t('editor.font', 'Font')}</span>
                  <IconChevronDown size={10} />
                </button>
                {showFontPicker && (
                  <div className="cn-note-editor__font-popup" style={fontPopupStyle}>
                    {FONT_CATEGORIES.map((cat) => (
                      <div key={cat.label} className="cn-note-editor__font-category">
                        <div className="cn-note-editor__font-category-label">{getFontCategoryLabel(cat.label)}</div>
                        {cat.fonts.map((font) => (
                          <button
                            key={font}
                            className={`cn-note-editor__font-item${currentFont.includes(font) ? ' cn-note-editor__font-item--active' : ''}`}
                            style={{ fontFamily: `'${font}', sans-serif` }}
                            onClick={() => handleSetFont(font)}
                          >
                            {font}
                            {CYRILLIC_FONTS.has(font) && <span className="cn-note-editor__cyr-badge" title={t('tooltips.cyrillic_support')}>{t('editor.cyrillic_badge', 'CYR')}</span>}
                            {currentFont.includes(font) && <span className="cn-note-editor__active-mark">✓</span>}
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div ref={fontSizeRef} className="cn-note-editor__popup-anchor">
                <button className={`cn-note-editor__tb cn-note-editor__tb--wide${showFontSize ? ' cn-note-editor__tb--active' : ''}`} onClick={() => { setShowFontSize(!showFontSize); setShowFontPicker(false); setShowColorPicker(false); setShowEmoji(false); }} title={t('tooltips.font_size')}>
                  <span className="cn-note-editor__tb-label">{currentFontSize ? currentFontSize.replace('px', '') : t('editor.size', 'Size')}</span>
                  <IconChevronDown size={10} />
                </button>
                {showFontSize && (
                  <div className="cn-note-editor__fontsize-popup" style={fontSizePopupStyle}>
                    {FONT_SIZES.map((s) => (
                      <button
                        key={s.value}
                        className={`cn-note-editor__fontsize-item${currentFontSize === s.value ? ' cn-note-editor__fontsize-item--active' : ''}`}
                        onClick={() => handleSetFontSize(s.value)}
                      >
                        <span style={{ fontSize: s.value }}>{s.label}px</span>
                        {currentFontSize === s.value && <span className="cn-note-editor__active-mark">✓</span>}
                      </button>
                    ))}
                    <button className="cn-note-editor__color-reset" onClick={() => { editor.chain().focus().unsetFontSize().run(); setShowFontSize(false); }}>{t('editor.reset_size', 'Reset size')}</button>
                  </div>
                )}
              </div>
            </div>

            <div className="cn-note-editor__toolbar-group cn-note-editor__toolbar-group--compact">
              <button className={`cn-note-editor__tb${editor.isActive('blockquote') ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().toggleBlockquote().run()} title={t('tooltips.quote')}><IconQuote size={14} /></button>
              <button className={`cn-note-editor__tb${editor.isActive('codeBlock') ? ' cn-note-editor__tb--active' : ''}`} onClick={handleToggleCodeBlock} title={t('tooltips.code_block')}>{'</>'}</button>
              <button className="cn-note-editor__tb" onClick={() => editor.chain().focus().setHorizontalRule().run()} title={t('tooltips.rule')}><IconMinus size={14} /></button>
            </div>

            <div className="cn-note-editor__toolbar-group">
              <button className="cn-note-editor__tb" onClick={handleInsertTable} title={t('tooltips.table')}><IconTable size={14} /></button>
              <button className="cn-note-editor__tb" onClick={() => { void handleInsertImage(); }} title={t('tooltips.image')}><IconImageIcon size={14} /></button>
              <button className="cn-note-editor__tb" onClick={handleInsertYoutube} title={t('tooltips.youtube')}><IconYoutube size={14} /></button>
              <button className="cn-note-editor__tb" onClick={handleInsertMermaid} title={t('tooltips.mermaid')}><IconGitBranch size={14} /></button>
              <button className="cn-note-editor__tb" onClick={handleInsertMath} title={t('tooltips.math')}><IconSigma size={14} /></button>
            </div>

            <div className="cn-note-editor__toolbar-group cn-note-editor__toolbar-group--compact">
              <button className={`cn-note-editor__tb${editor.isActive({ textAlign: 'left' }) ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().setTextAlign('left').run()} title={t('tooltips.align_left')}><IconAlignLeft size={14} /></button>
              <button className={`cn-note-editor__tb${editor.isActive({ textAlign: 'center' }) ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().setTextAlign('center').run()} title={t('tooltips.align_center')}><IconAlignCenter size={14} /></button>
              <button className={`cn-note-editor__tb${editor.isActive({ textAlign: 'right' }) ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().setTextAlign('right').run()} title={t('tooltips.align_right')}><IconAlignRight size={14} /></button>
            </div>

            <div className="cn-note-editor__toolbar-group cn-note-editor__toolbar-group--compact">
              <div ref={emojiRef} className="cn-note-editor__popup-anchor">
                <button className={`cn-note-editor__tb${showEmoji ? ' cn-note-editor__tb--active' : ''}`} onClick={() => { setShowEmoji(!showEmoji); setShowColorPicker(false); setShowFontPicker(false); setShowFontSize(false); }} title={t('tooltips.emoji')}>
                  <IconSmile size={14} />
                </button>
                {showEmoji && (
                  <div className="cn-note-editor__emoji-popup" style={emojiPopupStyle}>
                    {EMOJI_CATEGORIES.map((cat) => (
                      <div key={cat.label} className="cn-note-editor__emoji-category">
                        <div className="cn-note-editor__emoji-category-label">{getEmojiCategoryLabel(cat.label)}</div>
                        <div className="cn-note-editor__emoji-grid">
                          {cat.emojis.map((em) => (
                            <button key={em} className="cn-note-editor__emoji-btn" onClick={() => handleInsertEmoji(em)}>{em}</button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="cn-note-editor__toolbar-row cn-note-editor__toolbar-row--text-tools">
            <div className="cn-note-editor__toolbar-group cn-note-editor__toolbar-group--wide cn-note-editor__toolbar-group--text-strip">
              <button className="cn-note-editor__text-op" onClick={handleCleanText}>
                {t('notes.clean_text', 'CLEAN TEXT')}
              </button>
              <button className="cn-note-editor__text-op" onClick={handleUppercaseText}>
                {t('notes.uppercase', 'UPPERCASE')}
              </button>
              <button className="cn-note-editor__text-op" onClick={handleLowercaseText}>
                {t('notes.lowercase', 'LOWERCASE')}
              </button>
            </div>

            <div className="cn-note-editor__toolbar-group cn-note-editor__toolbar-group--wide cn-note-editor__toolbar-group--text-strip">
              <button className="cn-note-editor__text-op cn-note-editor__text-op--icon" onClick={handleFormatText}>
                <IconSparkles size={13} />
                <span>{t('notes.format_text', 'FORMAT')}</span>
              </button>
              <button
                className={`cn-note-editor__text-op cn-note-editor__text-op--icon${spellErrors.length > 0 ? ' cn-note-editor__text-op--danger' : ''}`}
                onClick={() => void handleSpellCheck()}
                disabled={isCheckingSpelling}
              >
                <IconSpellCheck size={13} />
                <span>{isCheckingSpelling ? '...' : t('notes.spell_check', 'SPELL')}</span>
                {spellErrors.length > 0 && (
                  <span className="cn-note-editor__text-op-count">{spellErrors.length}</span>
                )}
              </button>
              {spellErrors.length > 0 && (
                <button
                  className="cn-note-editor__text-op cn-note-editor__text-op--icon cn-note-editor__text-op--success"
                  onClick={() => void handleFixSpelling()}
                  disabled={isFixingSpelling}
                >
                  <IconWand size={13} />
                  <span>{isFixingSpelling ? '...' : t('notes.fix_all', 'FIX ALL')}</span>
                </button>
              )}
              <span className="cn-note-editor__text-scope">{activeScopeLabel}</span>
              {spellLang && <span className="cn-note-editor__text-scope">{spellLang.toUpperCase()}</span>}
            </div>
          </div>
        </div>
      )}

      {(spellErrors.length > 0 || spellLang) && (
        <div className={`cn-note-editor__spell-bar${spellErrors.length === 0 ? ' cn-note-editor__spell-bar--clean' : ''}`}>
          {spellErrors.length === 0 ? (
            <span className="cn-note-editor__spell-status">
              {t('notes.spell_no_errors', 'NO SPELLING ISSUES')}
            </span>
          ) : (
            <>
              <span className="cn-note-editor__spell-status">{activeScopeLabel}</span>
              {spellErrors.slice(0, 8).map((error, index) => (
                <span key={`${error.word}-${index}`} className="cn-note-editor__spell-word">
                  <span className="cn-note-editor__spell-wrong">{error.word}</span>
                  {error.suggestions.length > 0 && (
                    <span className="cn-note-editor__spell-suggest"> -&gt; {error.suggestions[0]}</span>
                  )}
                </span>
              ))}
              {spellErrors.length > 8 && (
                <span className="cn-note-editor__spell-more">+{spellErrors.length - 8}</span>
              )}
            </>
          )}
        </div>
      )}

      {/* ── EDITOR CONTENT ── */}
      <div className="cn-note-editor__body" ref={editorBodyRef}>
        <EditorContent editor={editor} className="cn-note-editor__content" />

        {/* Slash command popup */}
        {showSlash && slashPos && filteredSlash.length > 0 && (
          <div
            ref={slashRef}
            className="cn-note-editor__slash-popup"
            style={{ top: slashPos.top, left: slashPos.left }}
          >
            {(() => {
              const groups = new Map<string, typeof filteredSlash>();
              filteredSlash.forEach(c => {
                const g = groups.get(c.group) || [];
                g.push(c);
                groups.set(c.group, g);
              });
              return Array.from(groups.entries()).map(([group, cmds]) => (
                <div key={group}>
                  <div className="cn-note-editor__slash-group">{getSlashGroupLabel(group)}</div>
                  {cmds.map((c) => (
                    <button
                      key={c.command}
                      className="cn-note-editor__slash-item"
                      onClick={() => handleSlashCommand(c.command)}
                    >
                      <span className="cn-note-editor__slash-icon">{c.icon}</span>
                      <span>{getSlashCommandLabel(c.command)}</span>
                    </button>
                  ))}
                </div>
              ));
            })()}
          </div>
        )}
      </div>

      {/* ── FOOTER ── */}
      <div className="cn-note-editor__footer">
        <div className="cn-note-editor__footer-meta">
          <span className="cn-note-editor__word-count">
            {t('notes.word_count', { count: wordCount, defaultValue: `${wordCount} words` })}
          </span>
          <span className="cn-note-editor__word-count">
            {t('notes.versions', 'VERSIONS')}: {versions.length}
          </span>
        </div>
        <span className={`cn-note-editor__save-status cn-note-editor__save-status--${autoSaveStatus}`}>
          {autoSaveStatus === 'saving'
            ? t('notes.saving', '● SAVING...')
            : autoSaveStatus === 'saved'
              ? t('notes.saved', '✓ SAVED')
              : ''}
        </span>
      </div>
    </div>
  );
}
