// TipTapEditor.tsx — Full WYSIWYG editor for Compose blocks
import { useEditor, EditorContent, Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import { TextStyleKit } from '@tiptap/extension-text-style';
import Highlight from '@tiptap/extension-highlight';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Image from '@tiptap/extension-image';
import Link from '@tiptap/extension-link';
import { Table } from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import Placeholder from '@tiptap/extension-placeholder';
import { useEffect, useState, useRef, useCallback } from 'react';
import {
  IconBold, IconItalic, IconUnderline, IconStrikethrough,
  IconAlignLeft, IconAlignCenter, IconAlignRight, IconAlignJustify,
  IconHeading1, IconHeading2, IconHeading3, IconListIcon, IconListOrdered, IconCheckSquare,
  IconTable, IconCode2, IconQuote, IconUndo, IconRedo, IconImageIcon, IconLink,
  IconMinus, IconDelete, IconRows, IconColumns, IconChevronDown,
  IconIndent, IconOutdent, IconHighlighter, IconPalette, IconType,
  IconWrapText, IconArrowUp, IconArrowDown, IconArrowLeftDir, IconArrowRightDir,
} from '../common/BrutalIcons';
import { useTranslation } from 'react-i18next';
import { useAppDialogs } from '../common/AppDialogs';
import './TipTapEditor.css';

/* ── Color palette ── */
const COLOR_PALETTE = [
  '#000000', '#434343', '#666666', '#999999', '#cccccc', '#ffffff',
  '#e53935', '#d81b60', '#8e24aa', '#5e35b1', '#3949ab', '#1e88e5',
  '#039be5', '#00acc1', '#00897b', '#43a047', '#7cb342', '#c0ca33',
  '#fdd835', '#ffb300', '#fb8c00', '#f4511e', '#6d4c41', '#546e7a',
];

/* ── Font families ── */
const FONT_FAMILIES = [
  { label: 'Default', value: '' },
  { label: 'Inter', value: 'Inter' },
  { label: 'Roboto', value: 'Roboto' },
  { label: 'Open Sans', value: 'Open Sans' },
  { label: 'Merriweather', value: 'Merriweather' },
  { label: 'JetBrains Mono', value: 'JetBrains Mono' },
  { label: 'Fira Code', value: 'Fira Code' },
  { label: 'Lora', value: 'Lora' },
  { label: 'Montserrat', value: 'Montserrat' },
  { label: 'Poppins', value: 'Poppins' },
  { label: 'Georgia', value: 'Georgia' },
  { label: 'Courier New', value: 'Courier New' },
];

/* ── Font sizes ── */
const FONT_SIZES = ['12px', '14px', '16px', '18px', '20px', '24px', '28px', '32px', '40px', '48px'];

/* ── Line spacing ── */
const LINE_SPACINGS = [
  { label: 'Tight', value: '1.2' },
  { label: 'Normal', value: '1.6' },
  { label: 'Loose', value: '2.0' },
];

/* ── Highlight colors ── */
const HIGHLIGHT_COLORS = [
  '#fef08a', '#bbf7d0', '#bfdbfe', '#e9d5ff', '#fecaca',
  '#fed7aa', '#d1fae5', '#dbeafe', '#f3e8ff', '#ffe4e6',
];

interface TipTapEditorProps {
  initialContent: string;
  onChange: (html: string) => void;
  autofocus?: boolean;
}

export function TipTapEditor({ initialContent, onChange, autofocus }: TipTapEditorProps) {
  const { t } = useTranslation();
  const { showPrompt } = useAppDialogs();

  const [showFontPicker, setShowFontPicker] = useState(false);
  const [showFontSize, setShowFontSize] = useState(false);
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [showHighlightPicker, setShowHighlightPicker] = useState(false);
  const [showLineSpacing, setShowLineSpacing] = useState(false);
  const [currentFont, setCurrentFont] = useState('');
  const [currentFontSize, setCurrentFontSize] = useState('');
  const [currentLineSpacing, setCurrentLineSpacing] = useState('');

  const fontRef = useRef<HTMLDivElement>(null);
  const fontSizeRef = useRef<HTMLDivElement>(null);
  const colorRef = useRef<HTMLDivElement>(null);
  const highlightRef = useRef<HTMLDivElement>(null);
  const lineSpacingRef = useRef<HTMLDivElement>(null);

  const closeAllPopups = useCallback(() => {
    setShowFontPicker(false);
    setShowFontSize(false);
    setShowColorPicker(false);
    setShowHighlightPicker(false);
    setShowLineSpacing(false);
  }, []);

  const editor = useEditor({
    extensions: [
      StarterKit,
      Underline,
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      TextStyleKit,
      Highlight.configure({ multicolor: true }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Image,
      Link.configure({
        openOnClick: false,
        autolink: true,
        defaultProtocol: 'https',
      }),
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      Placeholder.configure({ placeholder: t('editor.start_typing', 'Start typing...') }),
    ],
    content: initialContent,
    onUpdate: ({ editor }: { editor: Editor }) => {
      onChange(editor.getHTML());
      extractMarks(editor);
    },
    onSelectionUpdate: ({ editor: ed }: { editor: Editor }) => {
      extractMarks(ed);
    },
    autofocus: autofocus ? 'end' : false,
  });

  const getLineSpacingLabel = useCallback((label: string) => {
    switch (label) {
      case 'Tight':
        return t('editor.line_spacing.tight', 'Tight');
      case 'Normal':
        return t('editor.line_spacing.normal', 'Normal');
      case 'Loose':
        return t('editor.line_spacing.loose', 'Loose');
      default:
        return label;
    }
  }, [t]);

  const extractMarks = useCallback((ed: Editor) => {
    try {
      const attrs = ed.getAttributes('textStyle');
      setCurrentFont(attrs?.fontFamily || '');
      setCurrentFontSize(attrs?.fontSize || '');
      setCurrentLineSpacing(attrs?.lineHeight || '');
    } catch { /* editor might be in transition */ }
  }, []);

  useEffect(() => {
    if (editor && initialContent !== editor.getHTML()) {
      // Optional sync
    }
  }, [initialContent, editor]);

  // Close popups on outside click
  useEffect(() => {
    const anyOpen = showFontPicker || showFontSize || showColorPicker || showHighlightPicker || showLineSpacing;
    if (!anyOpen) return;
    const handler = (e: MouseEvent) => {
      if (showFontPicker && fontRef.current && !fontRef.current.contains(e.target as Node)) setShowFontPicker(false);
      if (showFontSize && fontSizeRef.current && !fontSizeRef.current.contains(e.target as Node)) setShowFontSize(false);
      if (showColorPicker && colorRef.current && !colorRef.current.contains(e.target as Node)) setShowColorPicker(false);
      if (showHighlightPicker && highlightRef.current && !highlightRef.current.contains(e.target as Node)) setShowHighlightPicker(false);
      if (showLineSpacing && lineSpacingRef.current && !lineSpacingRef.current.contains(e.target as Node)) setShowLineSpacing(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showFontPicker, showFontSize, showColorPicker, showHighlightPicker, showLineSpacing]);

  if (!editor) {
    return null;
  }

  const ToolbarBtn = ({ action, isActive, icon: Icon, title }: any) => (
    <button
      className={`cn-tiptap-toolbar__btn ${isActive ? 'is-active' : ''}`}
      onClick={(e) => { e.preventDefault(); action(); }}
      title={title}
    >
      <Icon size={14} />
    </button>
  );

  const handleSetFont = (fontName: string) => {
    if (!fontName) {
      editor.chain().focus().unsetFontFamily().run();
    } else {
      editor.chain().focus().setFontFamily(fontName).run();
    }
    setShowFontPicker(false);
  };

  const handleSetFontSize = (size: string) => {
    editor.chain().focus().setFontSize(size).run();
    setShowFontSize(false);
  };

  const handleSetColor = (color: string) => {
    editor.chain().focus().setColor(color).run();
    setShowColorPicker(false);
  };

  const handleSetHighlight = (color: string) => {
    editor.chain().focus().toggleHighlight({ color }).run();
    setShowHighlightPicker(false);
  };

  const handleSetLineSpacing = (val: string) => {
    editor.chain().focus().setLineHeight(val).run();
    setShowLineSpacing(false);
  };

  const handleEditLink = useCallback(async () => {
    const previousUrl = editor.getAttributes('link').href ?? '';
    const url = await showPrompt({
      title: t('tooltips.link', 'Link'),
      message: t('dialogs.link_url', 'URL'),
      defaultValue: previousUrl,
      inputType: 'url',
      inputMode: 'url',
      allowEmpty: true,
      confirmLabel: t('actions.apply', 'APPLY'),
    });

    if (url === null) return;
    if (url === '') {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      return;
    }

    editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
  }, [editor, showPrompt, t]);

  const handleInsertImage = useCallback(async () => {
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

  return (
    <div className="cn-tiptap-editor">
      <div className="cn-tiptap-toolbar">
        {/* Undo/Redo */}
        <div className="cn-tiptap-toolbar__group">
          <ToolbarBtn action={() => editor.chain().focus().undo().run()} isActive={false} icon={IconUndo} title={t("tooltips.undo", "Undo")} />
          <ToolbarBtn action={() => editor.chain().focus().redo().run()} isActive={false} icon={IconRedo} title={t("tooltips.redo", "Redo")} />
        </div>
        <div className="cn-tiptap-toolbar__divider" />

        {/* Font family dropdown */}
        <div ref={fontRef} className="cn-tiptap-toolbar__popup-anchor">
          <button
            className={`cn-tiptap-toolbar__dropdown-btn${showFontPicker ? ' is-active' : ''}`}
            onClick={() => { closeAllPopups(); setShowFontPicker(!showFontPicker); }}
            title={t("tooltips.font_family", "Font Family")}
          >
            <IconType size={13} />
            <span className="cn-tiptap-toolbar__dropdown-label">
              {currentFont ? currentFont.split(',')[0].replace(/'/g, '') : t('editor.font', 'Font')}
            </span>
            <IconChevronDown size={10} />
          </button>
          {showFontPicker && (
            <div className="cn-tiptap-toolbar__popup cn-tiptap-toolbar__font-popup">
              {FONT_FAMILIES.map((f) => (
                <button
                  key={f.value}
                  className={`cn-tiptap-toolbar__font-item${currentFont === f.value ? ' is-active' : ''}`}
                  style={f.value ? { fontFamily: `'${f.value}', sans-serif` } : {}}
                  onClick={() => handleSetFont(f.value)}
                >
                  {f.value ? f.label : t('editor.default_font', 'Default')}
                  {currentFont === f.value && <span className="cn-tiptap-toolbar__check">✓</span>}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Font size dropdown */}
        <div ref={fontSizeRef} className="cn-tiptap-toolbar__popup-anchor">
          <button
            className={`cn-tiptap-toolbar__dropdown-btn${showFontSize ? ' is-active' : ''}`}
            onClick={() => { closeAllPopups(); setShowFontSize(!showFontSize); }}
            title={t("tooltips.font_size", "Font Size")}
          >
            <span className="cn-tiptap-toolbar__dropdown-label">
              {currentFontSize ? currentFontSize.replace('px', '') : t('editor.size', 'Size')}
            </span>
            <IconChevronDown size={10} />
          </button>
          {showFontSize && (
            <div className="cn-tiptap-toolbar__popup cn-tiptap-toolbar__fontsize-popup">
              {FONT_SIZES.map((s) => (
                <button
                  key={s}
                  className={`cn-tiptap-toolbar__fontsize-item${currentFontSize === s ? ' is-active' : ''}`}
                  onClick={() => handleSetFontSize(s)}
                >
                  <span style={{ fontSize: s }}>{s.replace('px', '')}px</span>
                  {currentFontSize === s && <span className="cn-tiptap-toolbar__check">✓</span>}
                </button>
              ))}
              <button
                className="cn-tiptap-toolbar__reset-btn"
                onClick={() => { editor.chain().focus().unsetFontSize().run(); setShowFontSize(false); }}
              >
                {t('actions.reset', 'RESET')}
              </button>
            </div>
          )}
        </div>
        <div className="cn-tiptap-toolbar__divider" />

        {/* Text formatting */}
        <div className="cn-tiptap-toolbar__group">
          <ToolbarBtn action={() => editor.chain().focus().toggleBold().run()} isActive={editor.isActive('bold')} icon={IconBold} title={t("tooltips.bold_markdown", "Bold")} />
          <ToolbarBtn action={() => editor.chain().focus().toggleItalic().run()} isActive={editor.isActive('italic')} icon={IconItalic} title={t("tooltips.italic_markdown", "Italic")} />
          <ToolbarBtn action={() => editor.chain().focus().toggleUnderline().run()} isActive={editor.isActive('underline')} icon={IconUnderline} title={t("tooltips.underline_markdown", "Underline")} />
          <ToolbarBtn action={() => editor.chain().focus().toggleStrike().run()} isActive={editor.isActive('strike')} icon={IconStrikethrough} title={t("tooltips.strikethrough_markdown", "Strikethrough")} />
        </div>
        <div className="cn-tiptap-toolbar__divider" />

        {/* Color picker */}
        <div ref={colorRef} className="cn-tiptap-toolbar__popup-anchor">
          <button
            className={`cn-tiptap-toolbar__btn${showColorPicker ? ' is-active' : ''}`}
            onClick={() => { closeAllPopups(); setShowColorPicker(!showColorPicker); }}
            title={t("tooltips.text_color", "Text Color")}
          >
            <IconPalette size={14} />
          </button>
          {showColorPicker && (
            <div className="cn-tiptap-toolbar__popup cn-tiptap-toolbar__color-popup">
              <div className="cn-tiptap-toolbar__color-grid">
                {COLOR_PALETTE.map((c) => (
                  <button
                    key={c}
                    className="cn-tiptap-toolbar__color-swatch"
                    style={{ background: c }}
                    onClick={() => handleSetColor(c)}
                    title={c}
                  />
                ))}
              </div>
              <button
                className="cn-tiptap-toolbar__reset-btn"
                onClick={() => { editor.chain().focus().unsetColor().run(); setShowColorPicker(false); }}
              >
                {t('editor.reset_color', 'Reset color')}
              </button>
            </div>
          )}
        </div>

        {/* Highlight color */}
        <div ref={highlightRef} className="cn-tiptap-toolbar__popup-anchor">
          <button
            className={`cn-tiptap-toolbar__btn${editor.isActive('highlight') ? ' is-active' : ''}${showHighlightPicker ? ' is-active' : ''}`}
            onClick={() => { closeAllPopups(); setShowHighlightPicker(!showHighlightPicker); }}
            title={t("tooltips.highlight", "Highlight")}
          >
            <IconHighlighter size={14} />
          </button>
          {showHighlightPicker && (
            <div className="cn-tiptap-toolbar__popup cn-tiptap-toolbar__highlight-popup">
              <div className="cn-tiptap-toolbar__color-grid">
                {HIGHLIGHT_COLORS.map((c) => (
                  <button
                    key={c}
                    className="cn-tiptap-toolbar__color-swatch"
                    style={{ background: c }}
                    onClick={() => handleSetHighlight(c)}
                    title={c}
                  />
                ))}
              </div>
              <button
                className="cn-tiptap-toolbar__reset-btn"
                onClick={() => { editor.chain().focus().unsetHighlight().run(); setShowHighlightPicker(false); }}
              >
                {t('editor.remove_highlight', 'Remove highlight')}
              </button>
            </div>
          )}
        </div>
        <div className="cn-tiptap-toolbar__divider" />

        {/* Headings */}
        <div className="cn-tiptap-toolbar__group">
          <ToolbarBtn action={() => editor.chain().focus().toggleHeading({ level: 1 }).run()} isActive={editor.isActive('heading', { level: 1 })} icon={IconHeading1} title={t("tooltips.heading_1", "Heading 1")} />
          <ToolbarBtn action={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} isActive={editor.isActive('heading', { level: 2 })} icon={IconHeading2} title={t("tooltips.heading_2", "Heading 2")} />
          <ToolbarBtn action={() => editor.chain().focus().toggleHeading({ level: 3 }).run()} isActive={editor.isActive('heading', { level: 3 })} icon={IconHeading3} title={t("tooltips.heading_3", "Heading 3")} />
        </div>
        <div className="cn-tiptap-toolbar__divider" />

        {/* Alignment */}
        <div className="cn-tiptap-toolbar__group">
          <ToolbarBtn action={() => editor.chain().focus().setTextAlign('left').run()} isActive={editor.isActive({ textAlign: 'left' })} icon={IconAlignLeft} title={t("tooltips.align_left", "Align Left")} />
          <ToolbarBtn action={() => editor.chain().focus().setTextAlign('center').run()} isActive={editor.isActive({ textAlign: 'center' })} icon={IconAlignCenter} title={t("tooltips.align_center", "Align Center")} />
          <ToolbarBtn action={() => editor.chain().focus().setTextAlign('right').run()} isActive={editor.isActive({ textAlign: 'right' })} icon={IconAlignRight} title={t("tooltips.align_right", "Align Right")} />
          <ToolbarBtn action={() => editor.chain().focus().setTextAlign('justify').run()} isActive={editor.isActive({ textAlign: 'justify' })} icon={IconAlignJustify} title={t("tooltips.justify", "Justify")} />
        </div>
        <div className="cn-tiptap-toolbar__divider" />

        {/* Lists */}
        <div className="cn-tiptap-toolbar__group">
          <ToolbarBtn action={() => editor.chain().focus().toggleBulletList().run()} isActive={editor.isActive('bulletList')} icon={IconListIcon} title={t("tooltips.bullet_list", "Bullet List")} />
          <ToolbarBtn action={() => editor.chain().focus().toggleOrderedList().run()} isActive={editor.isActive('orderedList')} icon={IconListOrdered} title={t("tooltips.numbered_list", "Ordered List")} />
          <ToolbarBtn action={() => editor.chain().focus().toggleTaskList().run()} isActive={editor.isActive('taskList')} icon={IconCheckSquare} title={t("tooltips.task_list", "Task List")} />
        </div>
        <div className="cn-tiptap-toolbar__divider" />

        {/* Indent / Outdent */}
        <div className="cn-tiptap-toolbar__group">
          <ToolbarBtn
            action={() => {
              // Sink list item or increase indent
              if (editor.isActive('listItem') || editor.isActive('taskItem')) {
                editor.chain().focus().sinkListItem(editor.isActive('taskItem') ? 'taskItem' : 'listItem').run();
              }
            }}
            isActive={false}
            icon={IconIndent}
            title={t("tooltips.indent", "Indent")}
          />
          <ToolbarBtn
            action={() => {
              if (editor.isActive('listItem') || editor.isActive('taskItem')) {
                editor.chain().focus().liftListItem(editor.isActive('taskItem') ? 'taskItem' : 'listItem').run();
              }
            }}
            isActive={false}
            icon={IconOutdent}
            title={t("tooltips.outdent", "Outdent")}
          />
        </div>
        <div className="cn-tiptap-toolbar__divider" />

        {/* Line spacing */}
        <div ref={lineSpacingRef} className="cn-tiptap-toolbar__popup-anchor">
          <button
            className={`cn-tiptap-toolbar__btn${showLineSpacing ? ' is-active' : ''}`}
            onClick={() => { closeAllPopups(); setShowLineSpacing(!showLineSpacing); }}
            title={t("tooltips.line_spacing", "Line Spacing")}
          >
            <IconWrapText size={14} />
          </button>
          {showLineSpacing && (
            <div className="cn-tiptap-toolbar__popup cn-tiptap-toolbar__spacing-popup">
              {LINE_SPACINGS.map((s) => (
                <button
                  key={s.value}
                  className={`cn-tiptap-toolbar__spacing-item${currentLineSpacing === s.value ? ' is-active' : ''}`}
                  onClick={() => handleSetLineSpacing(s.value)}
                >
                  {getLineSpacingLabel(s.label)} ({s.value})
                </button>
              ))}
              <button
                className="cn-tiptap-toolbar__reset-btn"
                onClick={() => { editor.chain().focus().unsetLineHeight().run(); setShowLineSpacing(false); }}
              >
                {t('actions.reset', 'RESET')}
              </button>
            </div>
          )}
        </div>
        <div className="cn-tiptap-toolbar__divider" />

        {/* Blocks & media */}
        <div className="cn-tiptap-toolbar__group">
          <ToolbarBtn action={() => editor.chain().focus().toggleBlockquote().run()} isActive={editor.isActive('blockquote')} icon={IconQuote} title={t("tooltips.quote", "Quote")} />
          <ToolbarBtn action={() => editor.chain().focus().toggleCodeBlock().run()} isActive={editor.isActive('codeBlock')} icon={IconCode2} title={t("tooltips.code_block", "Code Block")} />
          <ToolbarBtn action={() => { void handleEditLink(); }} isActive={editor.isActive('link')} icon={IconLink} title={t("tooltips.link", "Link")} />
          <ToolbarBtn action={() => { void handleInsertImage(); }} isActive={editor.isActive('image')} icon={IconImageIcon} title={t("tooltips.image", "Image")} />
          <ToolbarBtn action={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()} isActive={editor.isActive('table')} icon={IconTable} title={t("tooltips.insert_table", "Insert Table")} />
        </div>

        {/* Table tools (visible only when in table) */}
        {editor.isActive('table') && (
          <>
            <div className="cn-tiptap-toolbar__divider" />
            <div className="cn-tiptap-toolbar__group">
              <ToolbarBtn action={() => editor.chain().focus().addColumnAfter().run()} isActive={false} icon={IconColumns} title={t("tooltips.add_column", "Add Column")} />
              <ToolbarBtn action={() => editor.chain().focus().deleteColumn().run()} isActive={false} icon={IconMinus} title={t("tooltips.delete_column", "Delete Column")} />
              <ToolbarBtn action={() => editor.chain().focus().addRowAfter().run()} isActive={false} icon={IconRows} title={t("tooltips.add_row", "Add Row")} />
              <ToolbarBtn action={() => editor.chain().focus().deleteRow().run()} isActive={false} icon={IconMinus} title={t("tooltips.delete_row", "Delete Row")} />
              <ToolbarBtn action={() => editor.chain().focus().deleteTable().run()} isActive={false} icon={IconDelete} title={t("tooltips.delete_table", "Delete Table")} />
            </div>
            <div className="cn-tiptap-toolbar__divider" />
            <div className="cn-tiptap-toolbar__group">
              <ToolbarBtn
                action={() => {
                  // Move row up: swap current row with the one above
                  const { state, view } = editor;
                  const { selection } = state;
                  const resolved = state.doc.resolve(selection.from);
                  // Find tableRow depth
                  let rowDepth = -1;
                  for (let d = resolved.depth; d > 0; d--) {
                    if (resolved.node(d).type.name === 'tableRow') { rowDepth = d; break; }
                  }
                  if (rowDepth < 0) return;
                  const rowPos = resolved.before(rowDepth);
                  const rowNode = resolved.node(rowDepth);
                  // Find prev row
                  const parent = resolved.node(rowDepth - 1);
                  let rowIndex = -1;
                  let prevRowPos = -1;
                  let offset = resolved.start(rowDepth - 1);
                  parent.forEach((_child, childOffset, i) => {
                    if (offset + childOffset === rowPos) rowIndex = i;
                    if (rowIndex < 0) { prevRowPos = offset + childOffset; }
                  });
                  if (rowIndex <= 0) return; // already first row
                  const tr = state.tr;
                  tr.delete(rowPos, rowPos + rowNode.nodeSize);
                  tr.insert(prevRowPos, rowNode);
                  view.dispatch(tr);
                }}
                isActive={false}
                icon={IconArrowUp}
                title={t("tooltips.move_row_up", "Move Row Up")}
              />
              <ToolbarBtn
                action={() => {
                  // Move row down: swap current row with the one below
                  const { state, view } = editor;
                  const { selection } = state;
                  const resolved = state.doc.resolve(selection.from);
                  let rowDepth = -1;
                  for (let d = resolved.depth; d > 0; d--) {
                    if (resolved.node(d).type.name === 'tableRow') { rowDepth = d; break; }
                  }
                  if (rowDepth < 0) return;
                  const rowPos = resolved.before(rowDepth);
                  const rowNode = resolved.node(rowDepth);
                  const parent = resolved.node(rowDepth - 1);
                  let rowIndex = -1;
                  let offset = resolved.start(rowDepth - 1);
                  parent.forEach((_child, childOffset, i) => {
                    if (offset + childOffset === rowPos) rowIndex = i;
                  });
                  if (rowIndex < 0 || rowIndex >= parent.childCount - 1) return; // already last
                  const nextNode = parent.child(rowIndex + 1);
                  const nextPos = rowPos + rowNode.nodeSize;
                  const tr = state.tr;
                  tr.delete(nextPos, nextPos + nextNode.nodeSize);
                  tr.insert(rowPos, nextNode);
                  view.dispatch(tr);
                }}
                isActive={false}
                icon={IconArrowDown}
                title={t("tooltips.move_row_down", "Move Row Down")}
              />
              <ToolbarBtn
                action={() => {
                  // Move column left: swap cell content with left neighbor in every row
                  const { state, view } = editor;
                  const { selection } = state;
                  const resolved = state.doc.resolve(selection.from);
                  let cellDepth = -1;
                  for (let d = resolved.depth; d > 0; d--) {
                    const name = resolved.node(d).type.name;
                    if (name === 'tableCell' || name === 'tableHeader') { cellDepth = d; break; }
                  }
                  if (cellDepth < 0) return;
                  const row = resolved.node(cellDepth - 1);
                  const cellPos = resolved.before(cellDepth);
                  let cellIndex = -1;
                  let off = resolved.start(cellDepth - 1);
                  row.forEach((_c, cOff, i) => {
                    if (off + cOff === cellPos) cellIndex = i;
                  });
                  if (cellIndex <= 0) return;
                  // Swap columns in every row
                  const table = resolved.node(cellDepth - 2);
                  const tableStart = resolved.start(cellDepth - 2);
                  const tr = state.tr;
                  table.forEach((rowNode, rowOff) => {
                    const leftCell = rowNode.child(cellIndex - 1);
                    const rightCell = rowNode.child(cellIndex);
                    let leftPos = tableStart + rowOff + 1; // +1 for row opening
                    for (let i = 0; i < cellIndex - 1; i++) leftPos += rowNode.child(i).nodeSize;
                    const rightPos = leftPos + leftCell.nodeSize;
                    // Replace right with left content, left with right content
                    tr.replaceWith(tr.mapping.map(rightPos + 1), tr.mapping.map(rightPos + rightCell.nodeSize - 1), leftCell.content);
                    tr.replaceWith(tr.mapping.map(leftPos + 1), tr.mapping.map(leftPos + leftCell.nodeSize - 1), rightCell.content);
                  });
                  view.dispatch(tr);
                }}
                isActive={false}
                icon={IconArrowLeftDir}
                title={t("tooltips.move_column_left", "Move Column Left")}
              />
              <ToolbarBtn
                action={() => {
                  // Move column right: swap cell content with right neighbor in every row
                  const { state, view } = editor;
                  const { selection } = state;
                  const resolved = state.doc.resolve(selection.from);
                  let cellDepth = -1;
                  for (let d = resolved.depth; d > 0; d--) {
                    const name = resolved.node(d).type.name;
                    if (name === 'tableCell' || name === 'tableHeader') { cellDepth = d; break; }
                  }
                  if (cellDepth < 0) return;
                  const row = resolved.node(cellDepth - 1);
                  const cellPos = resolved.before(cellDepth);
                  let cellIndex = -1;
                  let off = resolved.start(cellDepth - 1);
                  row.forEach((_c, cOff, i) => {
                    if (off + cOff === cellPos) cellIndex = i;
                  });
                  if (cellIndex < 0 || cellIndex >= row.childCount - 1) return;
                  // Swap columns in every row
                  const table = resolved.node(cellDepth - 2);
                  const tableStart = resolved.start(cellDepth - 2);
                  const tr = state.tr;
                  table.forEach((rowNode, rowOff) => {
                    const leftCell = rowNode.child(cellIndex);
                    const rightCell = rowNode.child(cellIndex + 1);
                    let leftPos = tableStart + rowOff + 1;
                    for (let i = 0; i < cellIndex; i++) leftPos += rowNode.child(i).nodeSize;
                    const rightPos = leftPos + leftCell.nodeSize;
                    tr.replaceWith(tr.mapping.map(rightPos + 1), tr.mapping.map(rightPos + rightCell.nodeSize - 1), leftCell.content);
                    tr.replaceWith(tr.mapping.map(leftPos + 1), tr.mapping.map(leftPos + leftCell.nodeSize - 1), rightCell.content);
                  });
                  view.dispatch(tr);
                }}
                isActive={false}
                icon={IconArrowRightDir}
                title={t("tooltips.move_column_right", "Move Column Right")}
              />
            </div>
          </>
        )}
      </div>
      
      <div className="cn-tiptap-content">
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
