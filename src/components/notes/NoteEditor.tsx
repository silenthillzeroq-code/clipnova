// NoteEditor.tsx — Full-featured TipTap WYSIWYG editor
import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useEditor, EditorContent, Editor } from '@tiptap/react';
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
  IconNotes, IconPlus, IconChevronDown, IconShare2, IconDownload, IconMail,
  IconHighlighter, IconPalette, IconSuperscript,
  IconSubscript, IconYoutube,
  IconSmile, IconSearch, IconReplace, IconClose, IconGitBranch, IconSigma,
} from '../common/BrutalIcons';
import { invoke } from '@tauri-apps/api/core';
import { useNoteStore } from '../../store/noteStore';
import { useClipStore } from '../../store/clipStore';
import { useDragClipStore } from '../../store/dragClipStore';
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
  { label: '✦ Calligraphy', fonts: [
    'Alex Brush', 'Allura', 'Pinyon Script', 'Tangerine', 'Marck Script',
    'Rouge Script', 'Italianno', 'Petit Formal Script', 'Corinthia',
    'Great Vibes', 'Sacramento',
  ]},
  { label: '✎ Handwriting', fonts: [
    'Caveat', 'Dancing Script', 'Pacifico', 'Satisfy',
    'Kalam', 'Patrick Hand', 'Indie Flower', 'Shadows Into Light', 'Amatic SC',
    'Permanent Marker', 'Architects Daughter', 'Handlee', 'Gloria Hallelujah',
  ]},
  { label: '♛ Elegant', fonts: [
    'Cinzel', 'Spectral', 'Abril Fatface',
    'Yeseva One', 'Poiret One', 'Didact Gothic',
  ]},
  { label: '★ Decorative', fonts: [
    'Lobster', 'Righteous', 'Comfortaa', 'Bungee',
    'Orbitron', 'Audiowide', 'Monoton',
  ]},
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
  { label: '😀 Smileys', emojis: ['😀','😃','😄','😁','😅','😂','🤣','😊','😇','🙂','😉','😌','😍','🥰','😘','😗','😙','😚','😋','😛','😜','🤪','😝','🤑','🤗','🤭','🤫','🤔','🤐','🤨','😐','😑','😶','😏','😒','🙄','😬','😮‍💨','🤥','😌','😔','😪','🤤','😴'] },
  { label: '👋 Hands', emojis: ['👋','🤚','🖐️','✋','🖖','👌','🤌','🤏','✌️','🤞','🤟','🤘','🤙','👈','👉','👆','🖕','👇','☝️','👍','👎','✊','👊','🤛','🤜','👏','🙌','👐','🤲','🤝','🙏'] },
  { label: '🎉 Objects', emojis: ['🎉','🎊','🎈','🎁','🏆','🥇','⭐','🌟','✨','💫','🔥','💯','❤️','🧡','💛','💚','💙','💜','🖤','✅','❌','⚠️','🚀','💡','📌','📎','✏️','📝','📊','📈','💻','⌨️','🖥️','📱','⏰','🔔','🔑','🔒'] },
  { label: '🏳️ Symbols', emojis: ['➡️','⬅️','⬆️','⬇️','↗️','↘️','↙️','↖️','↕️','↔️','🔄','⏩','⏪','▶️','◀️','🔼','🔽','➕','➖','✖️','➗','♾️','💲','📧','©️','®️','™️'] },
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


/* ═══════════════════════════════════════════ */
export function NoteEditor() {
  const { t } = useTranslation();

  const activeNote = useNoteStore((s) => s.activeNote);
  const notes = useNoteStore((s) => s.notes);
  const updateNote = useNoteStore((s) => s.updateNote);
  const deleteNote = useNoteStore((s) => s.deleteNote);
  const toggleFavorite = useNoteStore((s) => s.toggleFavorite);
  const togglePinned = useNoteStore((s) => s.togglePinned);
  const saveVersion = useNoteStore((s) => s.saveVersion);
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
  const autoSaveRef = useRef<((html: string) => void) | null>(null);
  const editorBodyRef = useRef<HTMLDivElement>(null);
  const [currentFont, setCurrentFont] = useState('');
  const [currentFontSize, setCurrentFontSize] = useState('');

  // Stable extensions array — prevents editor recreation on re-renders
  const extensions = useMemo(() => [
    StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
    Image.configure({ inline: true, allowBase64: true }),
    Placeholder.configure({ placeholder: 'Start writing... (type / for commands)' }),
    Table.configure({ resizable: true }),
    TableRow, TableHeader, TableCell,
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    TextStyleKit,
    Highlight.configure({ multicolor: true }),
    TaskList, TaskItem.configure({ nested: true }),
    Superscript, Subscript,
    Youtube.configure({ inline: false, ccLanguage: 'en' }),
  ], []);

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
    const anyOpen = showNotesList || showFontPicker || showColorPicker || showEmoji || showFontSize;
    if (!anyOpen) return;
    const handler = (e: MouseEvent) => {
      if (showNotesList && notesListRef.current && !notesListRef.current.contains(e.target as Node)) setShowNotesList(false);
      if (showFontPicker && fontPickerRef.current && !fontPickerRef.current.contains(e.target as Node)) setShowFontPicker(false);
      if (showColorPicker && colorPickerRef.current && !colorPickerRef.current.contains(e.target as Node)) setShowColorPicker(false);
      if (showEmoji && emojiRef.current && !emojiRef.current.contains(e.target as Node)) setShowEmoji(false);
      if (showFontSize && fontSizeRef.current && !fontSizeRef.current.contains(e.target as Node)) setShowFontSize(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showNotesList, showFontPicker, showColorPicker, showEmoji]);

  // Keyboard: Ctrl+F for search
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'f') {
        e.preventDefault();
        setShowSearch((s) => !s);
      }
      if (e.key === 'Escape') {
        setShowSearch(false);
        setShowSlash(false);
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, []);

  useEffect(() => { return () => { if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current); }; }, []);


  const scheduleAutoSave = useCallback((htmlContent: string) => {
    if (!activeNote) return;
    setAutoSaveStatus('idle');
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    autoSaveTimer.current = setTimeout(async () => {
      setAutoSaveStatus('saving');
      try {
        await updateNote(activeNote.id, title, htmlContent);
        await saveVersion(activeNote.id, title, htmlContent, true);
        setAutoSaveStatus('saved');
      } catch { setAutoSaveStatus('idle'); }
    }, 2000);
  }, [activeNote, title, updateNote, saveVersion]);

  // Keep ref in sync with latest scheduleAutoSave
  useEffect(() => {
    autoSaveRef.current = scheduleAutoSave;
  }, [scheduleAutoSave]);

  const handleManualSave = useCallback(() => {
    if (!activeNote || !editor) return;
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    const content = editor.getHTML();
    updateNote(activeNote.id, title, content);
    saveVersion(activeNote.id, title, content, false);
    setAutoSaveStatus('saved');
  }, [activeNote, editor, title, updateNote, saveVersion]);

  const handleExit = useCallback(() => {
    if (activeNote && editor) {
      if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
      updateNote(activeNote.id, title, editor.getHTML());
    }
    deselectNote();
  }, [activeNote, editor, title, updateNote, deselectNote]);

  const handleSwitchNote = useCallback((id: string) => {
    if (activeNote && editor) updateNote(activeNote.id, title, editor.getHTML());
    selectNote(id);
    setShowNotesList(false);
  }, [activeNote, editor, title, updateNote, selectNote]);

  const handleCreateNew = useCallback(() => {
    if (activeNote && editor) updateNote(activeNote.id, title, editor.getHTML());
    createNote('Untitled');
    setShowNotesList(false);
  }, [activeNote, editor, title, updateNote, createNote]);

  const handleDelete = useCallback(() => {
    if (activeNote) deleteNote(activeNote.id);
  }, [activeNote, deleteNote]);

  // Insert clip content
  const insertClipContent = useCallback(async (clip: { id: string; content: string; content_type: string }) => {
    if (!editor) return;
    if (clip.content_type === 'image') {
      try {
        const src = await invoke<string>('get_image_original', { id: clip.id });
        editor.chain().focus().setImage({ src }).run();
      } catch (e) { console.error('[NoteEditor] insert image:', e); }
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

  // Table
  const handleInsertTable = useCallback(() => {
    editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
  }, [editor]);

  // YouTube
  const handleInsertYoutube = useCallback(() => {
    const url = window.prompt('YouTube URL:');
    if (url && editor) {
      editor.chain().focus().setYoutubeVideo({ src: url, width: 640, height: 360 }).run();
    }
  }, [editor]);

  // Mermaid — insert as code block with mermaid language class
  const handleInsertMermaid = useCallback(() => {
    if (!editor) return;
    editor.chain().focus().insertContent(
      '<pre><code class="language-mermaid">graph TD\n  A[Start] --> B{Decision}\n  B -->|Yes| C[OK]\n  B -->|No| D[End]</code></pre>\n<p></p>'
    ).run();
  }, [editor]);

  // Math (KaTeX) — insert as code block with math language class
  const handleInsertMath = useCallback(() => {
    if (!editor) return;
    editor.chain().focus().insertContent(
      '<pre><code class="language-math">E = mc^2</code></pre>\n<p></p>'
    ).run();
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
      case 'codeBlock': editor.chain().focus().toggleCodeBlock().run(); break;
      case 'hr': editor.chain().focus().setHorizontalRule().run(); break;
      case 'table': handleInsertTable(); break;
      case 'image':
        const imgUrl = window.prompt('Image URL:');
        if (imgUrl) editor.chain().focus().setImage({ src: imgUrl }).run();
        break;
      case 'youtube': handleInsertYoutube(); break;
      case 'mermaid': handleInsertMermaid(); break;
      case 'math': handleInsertMath(); break;
    }
  }, [editor, handleInsertTable, handleInsertYoutube, handleInsertMermaid, handleInsertMath]);

  // Search & Replace
  const handleSearchNext = useCallback(() => {
    if (!editor || !searchText) return;
    // Simple highlight approach — use browser find
    const el = editor.view.dom;
    const text = el.textContent || '';
    const idx = text.toLowerCase().indexOf(searchText.toLowerCase());
    if (idx >= 0) {
      // Use window.find for native highlighting
      window.getSelection()?.removeAllRanges();
      (window as unknown as { find: (s: string) => boolean }).find(searchText);
    }
  }, [editor, searchText]);

  const handleReplaceNext = useCallback(() => {
    if (!editor || !searchText) return;
    const html = editor.getHTML();
    const regex = new RegExp(searchText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const newHtml = html.replace(regex, replaceText);
    if (newHtml !== html) {
      editor.commands.setContent(newHtml);
      scheduleAutoSave(newHtml);
    }
  }, [editor, searchText, replaceText, scheduleAutoSave]);

  const handleReplaceAll = useCallback(() => {
    if (!editor || !searchText) return;
    const html = editor.getHTML();
    const regex = new RegExp(searchText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    const newHtml = html.replace(regex, replaceText);
    if (newHtml !== html) {
      editor.commands.setContent(newHtml);
      scheduleAutoSave(newHtml);
    }
  }, [editor, searchText, replaceText, scheduleAutoSave]);

  const handleTitleChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setTitle(e.target.value);
    if (activeNote && editor) scheduleAutoSave(editor.getHTML());
  }, [activeNote, editor, scheduleAutoSave]);

  // Filtered slash commands
  const filteredSlash = useMemo(() => {
    if (!slashFilter) return SLASH_COMMANDS;
    return SLASH_COMMANDS.filter(c =>
      c.label.toLowerCase().includes(slashFilter) ||
      c.command.toLowerCase().includes(slashFilter)
    );
  }, [slashFilter]);

  // Word count
  const wordCount = editor?.getText().trim().split(/\s+/).filter(Boolean).length ?? 0;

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
              onClick={() => setShowNotesList(!showNotesList)}
            >
              <IconNotes size={13} />
              <span>{t('labels.notes')}</span>
              <IconChevronDown size={11} />
            </button>
            {showNotesList && (
              <div className="cn-note-editor__notes-popup">
                <div className="cn-note-editor__notes-popup-header">
                  <span>{t('actions.replace_all')} {t('labels.notes')} ({notes.length})</span>
                  <button onClick={handleCreateNew}><IconPlus size={12} /> {t('actions.new_note')}</button>
                </div>
                <div className="cn-note-editor__notes-popup-list">
                  {notes.map((n) => (
                    <button
                      key={n.id}
                      className={`cn-note-editor__notes-popup-item${n.id === activeNote.id ? ' cn-note-editor__notes-popup-item--active' : ''}`}
                      onClick={() => handleSwitchNote(n.id)}
                    >
                      <span>{n.title || 'Untitled'}</span>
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
              <span>INSERT {selectedClipIds.size}</span>
            </button>
          )}
          <button className="cn-note-editor__hdr-btn" onClick={() => setShowSearch(s => !s)} title={t('tooltips.find')}>
            <IconSearch size={14} />
          </button>
          <button className="cn-note-editor__hdr-btn" onClick={handleManualSave} title={t('tooltips.save')}>
            <IconSave size={14} />
          </button>

          {/* Share dropdown */}
          <div style={{ position: 'relative' }}>
            <button
              className={`cn-note-editor__hdr-btn${showShare ? ' cn-note-editor__hdr-btn--active' : ''}`}
              onClick={() => setShowShare(!showShare)}
              title={t('notes.share', 'Share')}
            >
              <IconShare2 size={14} />
            </button>
            {showShare && (
              <div className="cn-note-editor__share-menu">
                <button
                  className="cn-note-editor__share-item"
                  onClick={() => {
                    if (!editor) return;
                    const text = editor.getText();
                    const subject = encodeURIComponent(title || 'Note');
                    const body = encodeURIComponent(text.slice(0, 2000));
                    window.open(`mailto:?subject=${subject}&body
=${body}`);
                    setShowShare(false);
                  }}
                >
                  <IconMail size={12} /> EMAIL
                </button>
                <div className="cn-note-editor__share-divider" />
                <button
                  className="cn-note-editor__share-item"
                  onClick={async () => {
                    if (!editor) return;
                    const md = `# ${title || 'Untitled'}\n\n` + editor.getText();
                    await navigator.clipboard.writeText(md);
                    setShowShare(false);
                  }}
                >
                  <IconDownload size={12} /> COPY AS MARKDOWN
                </button>
                <button
                  className="cn-note-editor__share-item"
                  onClick={async () => {
                    if (!editor) return;
                    await navigator.clipboard.writeText(editor.getText());
                    setShowShare(false);
                  }}
                >
                  <IconDownload size={12} /> COPY AS TEXT
                </button>
                <div className="cn-note-editor__share-divider" />
                <button
                  className="cn-note-editor__share-item"
                  onClick={() => {
                    if (!editor) return;
                    const md = `# ${title || 'Untitled'}\n\n` + editor.getText();
                    const blob = new Blob([md], { type: 'text/markdown' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `${title || 'note'}.md`;
                    a.click();
                    URL.revokeObjectURL(url);
                    setShowShare(false);
                  }}
                >
                  <IconDownload size={12} /> SAVE .MD
                </button>
                <button
                  className="cn-note-editor__share-item"
                  onClick={() => {
                    if (!editor) return;
                    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title || 'Note'}</title>
<style>body{font-family:system-ui;max-width:800px;margin:2rem auto;padding:0 1rem;line-height:1.6}</style>
</head><body><h1>${title || 'Note'}</h1>${editor.getHTML()}</body></html>`;
                    const blob = new Blob([html], { type: 'text/html' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `${title || 'note'}.html`;
                    a.click();
                    URL.revokeObjectURL(url);
                    setShowShare(false);
                  }}
                >
                  <IconDownload size={12} /> SAVE .HTML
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
          {/* History */}
          <button className="cn-note-editor__tb" onClick={() => editor.chain().focus().undo().run()} title={t('tooltips.undo')}><IconUndo size={14} /></button>
          <button className="cn-note-editor__tb" onClick={() => editor.chain().focus().redo().run()} title={t('tooltips.redo')}><IconRedo size={14} /></button>
          <span className="cn-note-editor__tb-sep" />

          {/* Headings */}
          <button className={`cn-note-editor__tb${editor.isActive('heading', { level: 1 }) ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()} title={t('tooltips.h1')}><IconHeading1 size={14} /></button>
          <button className={`cn-note-editor__tb${editor.isActive('heading', { level: 2 }) ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} title={t('tooltips.h2')}><IconHeading2 size={14} /></button>
          <button className={`cn-note-editor__tb${editor.isActive('heading', { level: 3 }) ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()} title={t('tooltips.h3')}><IconHeading3 size={14} /></button>
          <span className="cn-note-editor__tb-sep" />

          {/* Text formatting */}
          <button className={`cn-note-editor__tb${editor.isActive('bold') ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().toggleBold().run()} title={t('tooltips.bold')}><IconBold size={14} /></button>
          <button className={`cn-note-editor__tb${editor.isActive('italic') ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().toggleItalic().run()} title={t('tooltips.italic')}><IconItalic size={14} /></button>
          <button className={`cn-note-editor__tb${editor.isActive('underline') ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().toggleUnderline().run()} title={t('tooltips.underline')}><IconUnderline size={14} /></button>
          <button className={`cn-note-editor__tb${editor.isActive('strike') ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().toggleStrike().run()} title={t('tooltips.strike')}><IconStrikethrough size={14} /></button>
          <button className={`cn-note-editor__tb${editor.isActive('highlight') ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().toggleHighlight().run()} title={t('tooltips.highlight')}><IconHighlighter size={14} /></button>
          <button className={`cn-note-editor__tb${editor.isActive('superscript') ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().toggleSuperscript().run()} title={t('tooltips.superscript')}><IconSuperscript size={14} /></button>
          <button className={`cn-note-editor__tb${editor.isActive('subscript') ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().toggleSubscript().run()} title={t('tooltips.subscript')}><IconSubscript size={14} /></button>
          <button className={`cn-note-editor__tb${editor.isActive('code') ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().toggleCode().run()} title={t('tooltips.code')}><IconCode2 size={14} /></button>
          <span className="cn-note-editor__tb-sep" />

          {/* Color picker */}
          <div ref={colorPickerRef} className="cn-note-editor__popup-anchor">
            <button className={`cn-note-editor__tb${showColorPicker ? ' cn-note-editor__tb--active' : ''}`} onClick={() => { setShowColorPicker(!showColorPicker); setShowFontPicker(false); setShowEmoji(false); }} title={t('tooltips.text_color')}>
              <IconPalette size={14} />
            </button>
            {showColorPicker && (
              <div className="cn-note-editor__color-popup">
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
                  Reset color
                </button>
              </div>
            )}
          </div>

          {/* Font picker */}
          <div ref={fontPickerRef} className="cn-note-editor__popup-anchor">
            <button className={`cn-note-editor__tb cn-note-editor__tb--wide${showFontPicker ? ' cn-note-editor__tb--active' : ''}`} onClick={() => { setShowFontPicker(!showFontPicker); setShowColorPicker(false); setShowEmoji(false); setShowFontSize(false); }} title={t('tooltips.font')}>
              <span className="cn-note-editor__tb-label">{currentFont ? currentFont.split(',')[0].replace(/'/g, '') : 'Font'}</span>
              <IconChevronDown size={10} />
            </button>
            {showFontPicker && (
              <div className="cn-note-editor__font-popup">
                {FONT_CATEGORIES.map((cat) => (
                  <div key={cat.label} className="cn-note-editor__font-category">
                    <div className="cn-note-editor__font-category-label">{cat.label}</div>
                    {cat.fonts.map((font) => (
                      <button
                        key={font}
                        className={`cn-note-editor__font-item${currentFont.includes(font) ? ' cn-note-editor__font-item--active' : ''}`}
                        style={{ fontFamily: `'${font}', sans-serif` }}
                        onClick={() => handleSetFont(font)}
                      >
                      {font}
                        {CYRILLIC_FONTS.has(font) && <span className="cn-note-editor__cyr-badge" title={t('tooltips.cyrillic_support')}>кир</span>}
                        {currentFont.includes(font) && <span className="cn-note-editor__active-mark">✓</span>}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Font size picker */}
          <div ref={fontSizeRef} className="cn-note-editor__popup-anchor">
            <button className={`cn-note-editor__tb cn-note-editor__tb--wide${showFontSize ? ' cn-note-editor__tb--active' : ''}`} onClick={() => { setShowFontSize(!showFontSize); setShowFontPicker(false); setShowColorPicker(false); setShowEmoji(false); }} title={t('tooltips.font_size')}>
              <span className="cn-note-editor__tb-label">{currentFontSize ? currentFontSize.replace('px', '') : 'Size'}</span>
              <IconChevronDown size={10} />
            </button>
            {showFontSize && (
              <div className="cn-note-editor__fontsize-popup">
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
                <button className="cn-note-editor__color-reset" onClick={() => { editor.chain().focus().unsetFontSize().run(); setShowFontSize(false); }}>Reset size</button>
              </div>
            )}
          </div>
          <span className="cn-note-editor__tb-sep" />

          {/* Lists */}
          <button className={`cn-note-editor__tb${editor.isActive('bulletList') ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().toggleBulletList().run()} title={t('tooltips.bullet_list')}><IconListIcon size={14} /></button>
          <button className={`cn-note-editor__tb${editor.isActive('orderedList') ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().toggleOrderedList().run()} title={t('tooltips.numbered_list')}><IconListOrdered size={14} /></button>
          <button className={`cn-note-editor__tb${editor.isActive('taskList') ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().toggleTaskList().run()} title={t('tooltips.task_list')}><IconCheckSquare size={14} /></button>
          <span className="cn-note-editor__tb-sep" />

          {/* Blocks */}
          <button className={`cn-note-editor__tb${editor.isActive('blockquote') ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().toggleBlockquote().run()} title={t('tooltips.quote')}><IconQuote size={14} /></button>
          <button className={`cn-note-editor__tb${editor.isActive('codeBlock') ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().toggleCodeBlock().run()} title={t('tooltips.code_block')}>{'</>'}</button>
          <button className="cn-note-editor__tb" onClick={() => editor.chain().focus().setHorizontalRule().run()} title={t('tooltips.rule')}><IconMinus size={14} /></button>
          <span className="cn-note-editor__tb-sep" />

          {/* Media / Advanced */}
          <button className="cn-note-editor__tb" onClick={handleInsertTable} title={t('tooltips.table')}><IconTable size={14} /></button>
          <button className="cn-note-editor__tb" onClick={() => { const url = window.prompt('Image URL:'); if (url) editor.chain().focus().setImage({ src: url }).run(); }} title={t('tooltips.image')}><IconImageIcon size={14} /></button>
          <button className="cn-note-editor__tb" onClick={handleInsertYoutube} title={t('tooltips.youtube')}><IconYoutube size={14} /></button>
          <button className="cn-note-editor__tb" onClick={handleInsertMermaid} title={t('tooltips.mermaid')}><IconGitBranch size={14} /></button>
          <button className="cn-note-editor__tb" onClick={handleInsertMath} title={t('tooltips.math')}><IconSigma size={14} /></button>
          <span className="cn-note-editor__tb-sep" />

          {/* Alignment */}
          <button className={`cn-note-editor__tb${editor.isActive({ textAlign: 'left' }) ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().setTextAlign('left').run()} title={t('tooltips.align_left')}><IconAlignLeft size={14} /></button>
          <button className={`cn-note-editor__tb${editor.isActive({ textAlign: 'center' }) ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().setTextAlign('center').run()} title={t('tooltips.align_center')}><IconAlignCenter size={14} /></button>
          <button className={`cn-note-editor__tb${editor.isActive({ textAlign: 'right' }) ? ' cn-note-editor__tb--active' : ''}`} onClick={() => editor.chain().focus().setTextAlign('right').run()} title={t('tooltips.align_right')}><IconAlignRight size={14} /></button>
          <span className="cn-note-editor__tb-sep" />

          {/* Emoji */}
          <div ref={emojiRef} className="cn-note-editor__popup-anchor">
            <button className={`cn-note-editor__tb${showEmoji ? ' cn-note-editor__tb--active' : ''}`} onClick={() => { setShowEmoji(!showEmoji); setShowColorPicker(false); setShowFontPicker(false); }} title={t('tooltips.emoji')}>
              <IconSmile size={14} />
            </button>
            {showEmoji && (
              <div className="cn-note-editor__emoji-popup">
                {EMOJI_CATEGORIES.map((cat) => (
                  <div key={cat.label} className="cn-note-editor__emoji-category">
                    <div className="cn-note-editor__emoji-category-label">{cat.label}</div>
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
                  <div className="cn-note-editor__slash-group">{group}</div>
                  {cmds.map((c) => (
                    <button
                      key={c.command}
                      className="cn-note-editor__slash-item"
                      onClick={() => handleSlashCommand(c.command)}
                    >
                      <span className="cn-note-editor__slash-icon">{c.icon}</span>
                      <span>{c.label}</span>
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
        <span className="cn-note-editor__word-count">{wordCount} words</span>
        <span className={`cn-note-editor__save-status cn-note-editor__save-status--${autoSaveStatus}`}>
          {autoSaveStatus === 'saving' ? '● SAVING...' : autoSaveStatus === 'saved' ? '✓ SAVED' : ''}
        </span>
      </div>
    </div>
  );
}
