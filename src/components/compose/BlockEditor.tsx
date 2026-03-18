// BlockEditor.tsx — Full-screen block editor overlay with text transform tools
import { useState, useCallback, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  IconClose, IconSave, IconCaseSensitive, IconCaseUpper, IconCaseLower, IconScissors,
  IconArrowUpDown, IconCopy, IconRotate, IconCode2, IconLink, IconHash,
  IconSortAsc, IconSortDesc, IconEraser,
} from '../common/BrutalIcons';
import { useTranslation } from 'react-i18next';
import { useComposeStore } from '../../store/composeStore';
import type { ComposeBlock } from '../../lib/types';
import { TipTapEditor } from './TipTapEditor';
import { ImageEditor } from '../clips/ImageEditor';
import './BlockEditor.css';

interface BlockEditorProps {
  block: ComposeBlock;
  onClose: () => void;
}

/* ── Text Transforms ── */
function toTitleCase(str: string): string {
  return str.replace(/\w\S*/g, (txt) => txt.charAt(0).toUpperCase() + txt.slice(1).toLowerCase());
}

function deduplicateLines(text: string): string {
  const lines = text.split('\n');
  const seen = new Set<string>();
  return lines.filter((line) => {
    if (seen.has(line)) return false;
    seen.add(line);
    return true;
  }).join('\n');
}

function sortLines(text: string, desc = false): string {
  const lines = text.split('\n');
  lines.sort((a, b) => desc ? b.localeCompare(a) : a.localeCompare(b));
  return lines.join('\n');
}

function reverseLines(text: string): string {
  return text.split('\n').reverse().join('\n');
}

function trimLines(text: string): string {
  return text.split('\n').map((l) => l.trim()).join('\n');
}

export function BlockEditor({ block, onClose }: BlockEditorProps) {
  const { t } = useTranslation();
  const [content, setContent] = useState(block.content ?? '');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const updateBlock = useComposeStore((s) => s.updateBlock);
  const [showTools, setShowTools] = useState(false);

  // Focus textarea on mount
  useEffect(() => {
    setTimeout(() => textareaRef.current?.focus(), 50);
  }, []);

  // Save handler
  const handleSave = useCallback(async () => {
    await updateBlock({ ...block, content });
    onClose();
  }, [block, content, updateBlock, onClose]);

  // Keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        handleSave();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [handleSave, onClose]);

  // ── Text transform helpers ──
  // For TipTap (HTML content), we strip tags to transform, then re-wrap.
  // For code/textarea, we transform raw text directly.
  const isCode = block.block_type === 'code';
  const isImage = block.block_type === 'image';

  const applyTransform = useCallback((fn: (text: string) => string) => {
    if (isCode) {
      // Raw text transform
      setContent((prev) => fn(prev));
    } else {
      // For TipTap HTML: extract text, transform, wrap back in <p> tags
      const temp = document.createElement('div');
      temp.innerHTML = content;
      const plainText = temp.textContent || temp.innerText || '';
      const transformed = fn(plainText);
      // Re-wrap each line in <p> tags
      const html = transformed.split('\n').map((line) => `<p>${line || '<br>'}</p>`).join('');
      setContent(html);
    }
  }, [content, isCode]);

  const typeLabel = (block.block_type ?? 'text').toUpperCase();

  const ToolBtn = ({ icon: Icon, label, action }: { icon: typeof IconClose; label: string; action: () => void }) => (
    <button className="cn-block-editor__tool-btn" onClick={action} title={label}>
      <Icon size={13} />
      <span>{label}</span>
    </button>
  );

  return createPortal(
    <div className="cn-block-editor">
      <div className="cn-block-editor__backdrop" onClick={onClose} />
      <div className="cn-block-editor__modal">
        {/* Header */}
        <div className="cn-block-editor__header">
          <div className="cn-block-editor__header-left">
            <span className="cn-block-editor__type-badge">{typeLabel}</span>
            {!isImage && (
              <button
                className={`cn-block-editor__tools-toggle${showTools ? ' is-active' : ''}`}
                onClick={() => setShowTools(!showTools)}
                title={t("tooltips.text_transform_tools", "Text transform tools")}
              >
                <IconCode2 size={13} />
                <span>{t("sections.tools", "TOOLS")}</span>
              </button>
            )}
            <span className="cn-block-editor__hint">ESC to close · Ctrl+S to save</span>
          </div>
          <div className="cn-block-editor__header-right">
            <button className="cn-block-editor__btn" onClick={handleSave} title={t('tooltips.save')}>
              <IconSave size={14} />
              <span>{t('actions.save')}</span>
            </button>
            <button className="cn-block-editor__btn cn-block-editor__btn--close" onClick={onClose} title={t('tooltips.close')}>
              <IconClose size={14} />
            </button>
          </div>
        </div>

        {/* Tools strip */}
        {showTools && (
          <div className="cn-block-editor__tools-strip">
            <div className="cn-block-editor__tools-group">
              <span className="cn-block-editor__tools-label">{t("tools.case", "CASE")}</span>
              <ToolBtn icon={IconCaseUpper} label="UPPER" action={() => applyTransform((t) => t.toUpperCase())} />
              <ToolBtn icon={IconCaseLower} label="lower" action={() => applyTransform((t) => t.toLowerCase())} />
              <ToolBtn icon={IconCaseSensitive} label="Title" action={() => applyTransform(toTitleCase)} />
            </div>
            <div className="cn-block-editor__tools-divider" />
            <div className="cn-block-editor__tools-group">
              <span className="cn-block-editor__tools-label">{t("tools.lines", "LINES")}</span>
              <ToolBtn icon={IconScissors} label="Trim" action={() => applyTransform(trimLines)} />
              <ToolBtn icon={IconSortAsc} label="Sort ↑" action={() => applyTransform((t) => sortLines(t, false))} />
              <ToolBtn icon={IconSortDesc} label="Sort ↓" action={() => applyTransform((t) => sortLines(t, true))} />
              <ToolBtn icon={IconCopy} label="Dedup" action={() => applyTransform(deduplicateLines)} />
              <ToolBtn icon={IconRotate} label="Reverse" action={() => applyTransform(reverseLines)} />
              <ToolBtn icon={IconEraser} label="Empty ×" action={() => applyTransform((t) => t.split('\n').filter((l) => l.trim()).join('\n'))} />
            </div>
            <div className="cn-block-editor__tools-divider" />
            <div className="cn-block-editor__tools-group">
              <span className="cn-block-editor__tools-label">{t("tools.encode", "ENCODE")}</span>
              <ToolBtn icon={IconLink} label="URL Enc" action={() => applyTransform(encodeURIComponent)} />
              <ToolBtn icon={IconLink} label="URL Dec" action={() => applyTransform((t) => { try { return decodeURIComponent(t); } catch { return t; } })} />
              <ToolBtn icon={IconHash} label="Base64 Enc" action={() => applyTransform((t) => { try { return btoa(t); } catch { return t; } })} />
              <ToolBtn icon={IconHash} label="Base64 Dec" action={() => applyTransform((t) => { try { return atob(t); } catch { return t; } })} />
            </div>
            <div className="cn-block-editor__tools-divider" />
            <div className="cn-block-editor__tools-group">
              <span className="cn-block-editor__tools-label">{t("tools.other", "OTHER")}</span>
              <ToolBtn icon={IconArrowUpDown} label="Flip ⇅" action={() => applyTransform((t) => t.split('').reverse().join(''))} />
            </div>
          </div>
        )}

        {/* Editor area */}
        <div className="cn-block-editor__body">
          {isImage ? (
            <div className="cn-block-editor__image-wrapper">
              <ImageEditor
                imageSrc={content}
                clipId={block.source_clip_id ?? block.id}
              />
            </div>
          ) : isCode ? (
            <textarea
              ref={textareaRef}
              className={`cn-block-editor__textarea${isCode ? ' cn-block-editor__textarea--code' : ''}`}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              spellCheck={false}
            />
          ) : (
            <div className="cn-block-editor__tiptap-wrapper">
              <TipTapEditor
                initialContent={content}
                onChange={setContent}
                autofocus
              />
            </div>
          )}
        </div>

        {/* Footer stats */}
        {!isImage && (
          <div className="cn-block-editor__footer">
            <span>{content.length} chars</span>
            <span>{content.split('\n').length} lines</span>
            <span>{content.split(/\s+/).filter(Boolean).length} words</span>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
