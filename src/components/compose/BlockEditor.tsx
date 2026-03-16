// BlockEditor.tsx — Full-screen block editor overlay
import { useState, useCallback, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, Save } from 'lucide-react';
import { useComposeStore } from '../../store/composeStore';
import type { ComposeBlock } from '../../lib/types';
import './BlockEditor.css';

interface BlockEditorProps {
  block: ComposeBlock;
  onClose: () => void;
}

export function BlockEditor({ block, onClose }: BlockEditorProps) {
  const [content, setContent] = useState(block.content ?? '');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const updateBlock = useComposeStore((s) => s.updateBlock);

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

  const typeLabel = (block.block_type ?? 'text').toUpperCase();
  const isCode = block.block_type === 'code';

  return createPortal(
    <div className="cn-block-editor">
      <div className="cn-block-editor__backdrop" onClick={onClose} />
      <div className="cn-block-editor__modal">
        {/* Header */}
        <div className="cn-block-editor__header">
          <div className="cn-block-editor__header-left">
            <span className="cn-block-editor__type-badge">{typeLabel}</span>
            <span className="cn-block-editor__hint">ESC to close · Ctrl+S to save</span>
          </div>
          <div className="cn-block-editor__header-right">
            <button className="cn-block-editor__btn" onClick={handleSave} title="Save">
              <Save size={14} />
              <span>SAVE</span>
            </button>
            <button className="cn-block-editor__btn cn-block-editor__btn--close" onClick={onClose} title="Close">
              <X size={14} />
            </button>
          </div>
        </div>

        {/* Editor area */}
        <div className="cn-block-editor__body">
          <textarea
            ref={textareaRef}
            className={`cn-block-editor__textarea${isCode ? ' cn-block-editor__textarea--code' : ''}`}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            spellCheck={!isCode}
          />
        </div>

        {/* Footer stats */}
        <div className="cn-block-editor__footer">
          <span>{content.length} chars</span>
          <span>{content.split('\n').length} lines</span>
          <span>{content.split(/\s+/).filter(Boolean).length} words</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
