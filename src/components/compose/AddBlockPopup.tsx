import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  IconBookOpen,
  IconType,
  IconCode2,
  IconLink,
  IconHeading1,
  IconImageIcon,
  IconMinus,
  IconPanelRight,
  IconPresentation,
  IconTable,
  IconWarning,
  IconSigma,
  IconStats,
  IconCheckSquare,
  IconCopy,
  IconLayoutList,
  IconSplit,
} from '../common/BrutalIcons';
import { useComposeStore } from '../../store/composeStore';
import { createComposeClipSlotSpec } from '../../lib/composeClipBlocks';
import { createComposeMediaBlockSpec } from '../../lib/composeMedia';
import { buildComposeRowTemplateSpecs, type ComposeRowTemplateId } from '../../lib/composeRowTemplates';
import { buildComposeSlideTemplateSpecs, type ComposeSlideTemplateId } from '../../lib/composeSlideTemplates';
import './AddBlockPopup.css';

interface AddBlockPopupProps {
  onClose: () => void;
}

const CONTENT_BLOCKS = [
  { type: 'clip_slot', icon: IconCopy, key: 'clip' },
  { type: 'text', icon: IconType, key: 'text' },
  { type: 'media', icon: IconImageIcon, key: 'media' },
  { type: 'code', icon: IconCode2, key: 'code' },
  { type: 'link', icon: IconLink, key: 'link' },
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

const SLIDE_TEMPLATES = [
  { type: 'title_body' as const, icon: IconPresentation },
  { type: 'media_left' as const, icon: IconImageIcon },
  { type: 'media_right' as const, icon: IconPanelRight },
  { type: 'compare' as const, icon: IconSplit },
  { type: 'quote' as const, icon: IconBookOpen },
] as const;

export function AddBlockPopup({ onClose }: AddBlockPopupProps) {
  const { t } = useTranslation();
  const activeDocument = useComposeStore((s) => s.activeDocument);
  const appendRowFromSpecs = useComposeStore((s) => s.appendRowFromSpecs);
  const pushUndo = useComposeStore((s) => s.pushUndo);
  const isPresentationDocument = activeDocument?.template === 'presentation';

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
  const slideTemplateLabels = useMemo(
    () => ({
      title: t('compose.slide_template_content.title'),
      keyPoints: t('compose.slide_template_content.key_points'),
      caption: t('compose.slide_template_content.caption'),
      notes: t('compose.slide_template_content.notes'),
      quote: t('compose.slide_template_content.quote'),
      credit: t('compose.slide_template_content.credit'),
    }),
    [t],
  );

  const handleAdd = useCallback(
    (blockType: string) => {
      pushUndo();

      if (blockType === 'clip_slot') {
        void appendRowFromSpecs([createComposeClipSlotSpec()]);
        onClose();
        return;
      }

      if (blockType === 'media') {
        void appendRowFromSpecs([createComposeMediaBlockSpec()]);
        onClose();
        return;
      }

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

  const handleAddSlideTemplate = useCallback(
    (templateId: ComposeSlideTemplateId) => {
      pushUndo();
      void appendRowFromSpecs(buildComposeSlideTemplateSpecs(templateId, slideTemplateLabels));
      onClose();
    },
    [appendRowFromSpecs, onClose, pushUndo, slideTemplateLabels],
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

        {isPresentationDocument && (
          <>
            <span className="cn-add-block-popup__category">{t('compose.toolbar.slides')}</span>
            <div className="cn-add-block-popup__grid">
              {SLIDE_TEMPLATES.map(({ type, icon: Icon }) => (
                <button
                  key={type}
                  className="cn-add-block-popup__item"
                  onClick={() => handleAddSlideTemplate(type)}
                  type="button"
                >
                  <Icon size={18} />
                  <span className="cn-add-block-popup__item-label">
                    {t(`compose.slide_templates.${type}`)}
                  </span>
                </button>
              ))}
            </div>
          </>
        )}

        <span className="cn-add-block-popup__category">{t('compose.add_block_popup.content')}</span>
        <div className="cn-add-block-popup__grid">
          {CONTENT_BLOCKS.map(({ type, icon: Icon, key }) => (
            <button
              key={type}
              className="cn-add-block-popup__item"
              onClick={() => handleAdd(type)}
              type="button"
            >
              <Icon size={18} />
              <span className="cn-add-block-popup__item-label">
                {key === 'clip' ? t('labels.clip', 'CLIP') : t(`compose.block_types.${key}`)}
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
              type="button"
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
              type="button"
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
