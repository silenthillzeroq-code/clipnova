// SelectionToolbar.tsx — Floating action bar when clips are selected on the main screen
import { useTranslation } from 'react-i18next';
import {
  IconNotes, IconLayout, IconCollectionAdd, IconMerge, IconDelete, IconClose, IconCheckSquare, IconZap,
} from '../common/BrutalIcons';
import './SelectionToolbar.css';

interface SelectionToolbarProps {
  count: number;
  onCreateNote: () => void;
  onCreateCompose: () => void;
  onAddToCollection: () => void;
  onGenerateSnippet?: () => void;
  onMerge: () => void;
  onDelete: () => void;
  onClear: () => void;
  onSelectAll: () => void;
}

export function SelectionToolbar({
  count,
  onCreateNote,
  onCreateCompose,
  onAddToCollection,
  onGenerateSnippet,
  onMerge,
  onDelete,
  onClear,
  onSelectAll,
}: SelectionToolbarProps) {
  const { t } = useTranslation();

  if (count === 0) return null;

  return (
    <div className="cn-selection-toolbar">
      <div className="cn-selection-toolbar__count">
        <IconCheckSquare size={14} />
        <span>{count} {t('selection.selected', 'selected')}</span>
      </div>

      <div className="cn-selection-toolbar__divider" />

      <button
        className="cn-selection-toolbar__btn"
        onClick={onCreateNote}
        title={t('selection.create_note', 'Create Note')}
      >
        <IconNotes size={14} />
        <span>{t('selection.note', 'NOTE')}</span>
      </button>

      <button
        className="cn-selection-toolbar__btn"
        onClick={onCreateCompose}
        title={t('selection.create_compose', 'Create Compose')}
      >
        <IconLayout size={14} />
        <span>{t('selection.compose', 'COMPOSE')}</span>
      </button>

      <button
        className="cn-selection-toolbar__btn"
        onClick={onAddToCollection}
        title={t('selection.add_to_collection', 'Add to Collection')}
      >
        <IconCollectionAdd size={14} />
        <span>{t('selection.collection', 'COLLECTION')}</span>
      </button>

      {onGenerateSnippet && (
        <button
          className="cn-selection-toolbar__btn"
          onClick={onGenerateSnippet}
          title={t('selection.generate_snippet', 'Generate Snippet')}
        >
          <IconZap size={14} />
          <span>{t('selection.snippet', 'SNIPPET')}</span>
        </button>
      )}

      <button
        className="cn-selection-toolbar__btn"
        onClick={onMerge}
        title={t('selection.merge', 'Merge Clips')}
        disabled={count < 2}
      >
        <IconMerge size={14} />
        <span>{t('selection.merge_btn', 'MERGE')}</span>
      </button>

      <div className="cn-selection-toolbar__divider" />

      <button
        className="cn-selection-toolbar__btn cn-selection-toolbar__btn--danger"
        onClick={onDelete}
        title={t('actions.delete', 'Delete')}
      >
        <IconDelete size={14} />
      </button>

      <button
        className="cn-selection-toolbar__btn cn-selection-toolbar__btn--muted"
        onClick={onSelectAll}
        title={t('selection.select_all', 'Select All')}
      >
        <IconCheckSquare size={12} />
        <span>{t('selection.all', 'ALL')}</span>
      </button>

      <button
        className="cn-selection-toolbar__btn cn-selection-toolbar__btn--muted"
        onClick={onClear}
        title={t('selection.clear', 'Clear Selection')}
      >
        <IconClose size={14} />
      </button>
    </div>
  );
}
