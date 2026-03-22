import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  IconType,
  IconCode2,
  IconLink,
  IconImageIcon,
  IconHeading1,
  IconMinus,
  IconTable,
  IconWarning,
  IconSigma,
  IconStats,
  IconCheckSquare,
  IconLayoutList,
  IconSplit,
} from '../common/BrutalIcons';
import { useComposeStore } from '../../store/composeStore';
import { buildComposeRowTemplateSpecs, type ComposeRowTemplateId } from '../../lib/composeRowTemplates';
import './AddBlockPopup.css';

interface AddBlockPopupProps {
  onClose: () => void;
}

const CONTENT_BLOCKS = [
  { type: 'text', icon: IconType, key: 'text' },
  { type: 'code', icon: IconCode2, key: 'code' },
  { type: 'link', icon: IconLink, key: 'link' },
  { type: 'image', icon: IconImageIcon, key: 'image' },
  { type: 'table', icon: IconTable, key: 'table' },
  { type: 'callout', icon: IconWarning, key: 'callout' },
  { type: 'equation', icon: IconSigma, key: 'equation' },
  { type: 'chart', icon: IconStats, key: 'chart' },
] as const;

const STRUCTURE_BLOCKS = [
  { type: 'heading', icon: IconHeading1, key: 'heading' },
  { type: 'separator', icon: IconMinus, key: 'separator' },
] as const;

const TEMPLATE_ROWS = [
  { type: 'comparison' as const, icon: IconSplit },
  { type: 'checklist' as const, icon: IconCheckSquare },
  { type: 'notes_grid' as const, icon: IconLayoutList },
] as const;

export function AddBlockPopup({ onClose }: AddBlockPopupProps) {
  const { t } = useTranslation();
  const appendRowFromSpecs = useComposeStore((s) => s.appendRowFromSpecs);
  const pushUndo = useComposeStore((s) => s.pushUndo);

  const rowTemplateLabels = useMemo(
    () => ({
      pros: t('compose.row_template_content.pros'),
      cons: t('compose.row_template_content.cons'),
      checklist: t('compose.row_template_content.checklist'),
      notes: t('compose.row_template_content.notes'),
      actions: t('compose.row_template_content.actions'),
      followUp: t('compose.row_template_content.follow_up'),
    }),
    [t],
  );

  const handleAdd = useCallback(
    (blockType: string) => {
      pushUndo();

      let content: string | null = null;
      if (blockType === 'text') content = '';
      if (blockType === 'code') content = '';
      if (blockType === 'heading') content = t('compose.untitled');
      if (blockType === 'callout') content = '';
      if (blockType === 'separator') content = null;
      if (blockType === 'equation') content = 'E = mc^2';
      if (blockType === 'chart') content = 'A,10\nB,20\nC,15\nD,25';

      void appendRowFromSpecs([{ blockType, content }]);
      onClose();
    },
    [appendRowFromSpecs, onClose, pushUndo, t],
  );

  const handleAddTemplate = useCallback(
    (templateId: ComposeRowTemplateId) => {
      pushUndo();
      void appendRowFromSpecs(buildComposeRowTemplateSpecs(templateId, rowTemplateLabels));
      onClose();
    },
    [appendRowFromSpecs, onClose, pushUndo, rowTemplateLabels],
  );

  const handleOverlayClick = useCallback(
    (event: React.MouseEvent) => {
      if (event.target === event.currentTarget) onClose();
    },
    [onClose],
  );

  return (
    <div className="cn-add-block-overlay" onClick={handleOverlayClick}>
      <div className="cn-add-block-popup">
        <span className="cn-add-block-popup__title">{t('compose.add_block')}</span>

        <span className="cn-add-block-popup__category">{t('compose.add_block_popup.content')}</span>
        <div className="cn-add-block-popup__grid">
          {CONTENT_BLOCKS.map(({ type, icon: Icon, key }) => (
            <button
              key={type}
              className="cn-add-block-popup__item"
              onClick={() => handleAdd(type)}
            >
              <Icon size={18} />
              <span className="cn-add-block-popup__item-label">
                {t(`compose.block_types.${key}`)}
              </span>
            </button>
          ))}
        </div>

        <span className="cn-add-block-popup__category">{t('compose.add_block_popup.structure')}</span>
        <div className="cn-add-block-popup__grid">
          {STRUCTURE_BLOCKS.map(({ type, icon: Icon, key }) => (
            <button
              key={type}
              className="cn-add-block-popup__item"
              onClick={() => handleAdd(type)}
            >
              <Icon size={18} />
              <span className="cn-add-block-popup__item-label">
                {t(`compose.block_types.${key}`)}
              </span>
            </button>
          ))}
        </div>

        <span className="cn-add-block-popup__category">{t('labels.templates', 'TEMPLATES')}</span>
        <div className="cn-add-block-popup__grid">
          {TEMPLATE_ROWS.map(({ type, icon: Icon }) => (
            <button
              key={type}
              className="cn-add-block-popup__item"
              onClick={() => handleAddTemplate(type)}
            >
              <Icon size={18} />
              <span className="cn-add-block-popup__item-label">
                {t(`compose.row_templates.${type}`)}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
