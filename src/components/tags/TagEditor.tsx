import { useState, useRef, useEffect } from 'react';
import { X, Plus } from 'lucide-react';
import { useClipStore } from '../../store/clipStore';
import './TagEditor.css';

interface TagEditorProps {
    clipId: string;
    tags: string[];
    onClose: () => void;
}

export function TagEditor({ clipId, tags, onClose }: TagEditorProps) {
    const [currentTags, setCurrentTags] = useState<string[]>([...tags]);
    const [input, setInput] = useState('');
    const inputRef = useRef<HTMLInputElement>(null);
    const { updateTags } = useClipStore();

    useEffect(() => {
        inputRef.current?.focus();
    }, []);

    const addTag = () => {
        const tag = input.trim().toLowerCase().replace(/[^a-z0-9а-яёії-]/gi, '');
        if (tag && !currentTags.includes(tag)) {
            const next = [...currentTags, tag];
            setCurrentTags(next);
            updateTags(clipId, next);
        }
        setInput('');
    };

    const removeTag = (tag: string) => {
        const next = currentTags.filter(t => t !== tag);
        setCurrentTags(next);
        updateTags(clipId, next);
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            addTag();
        } else if (e.key === 'Escape') {
            onClose();
        } else if (e.key === 'Backspace' && !input && currentTags.length > 0) {
            removeTag(currentTags[currentTags.length - 1]);
        }
    };

    return (
        <div className="tag-editor" onClick={(e) => e.stopPropagation()}>
            <div className="tag-editor__tags">
                {currentTags.map(tag => (
                    <span key={tag} className="tag-editor__tag">
                        #{tag}
                        <button
                            className="tag-editor__tag-remove"
                            onClick={() => removeTag(tag)}
                        >
                            <X size={10} />
                        </button>
                    </span>
                ))}
                <div className="tag-editor__input-wrap">
                    <input
                        ref={inputRef}
                        className="tag-editor__input"
                        value={input}
                        onChange={e => setInput(e.target.value)}
                        onKeyDown={handleKeyDown}
                        placeholder={currentTags.length === 0 ? 'Add tag...' : ''}
                        maxLength={20}
                    />
                </div>
            </div>
            <div className="tag-editor__actions">
                <button className="tag-editor__add" onClick={addTag} disabled={!input.trim()}>
                    <Plus size={12} />
                </button>
            </div>
        </div>
    );
}
