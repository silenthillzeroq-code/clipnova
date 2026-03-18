// AddBlockPopup.tsx — Popup for selecting block type to add
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  IconType, IconCode2, IconLink, IconImageIcon, IconHeading1,
  IconMinus, IconTable, IconWarning, IconSigma, IconStats,
  IconListChecks, IconQuote, IconGitBranch, IconColumns,
} from '../common/BrutalIcons';
import { useComposeStore } from '../../store/composeStore';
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

const TEMPLATE_BLOCKS = [
  {
    type: 'text',
    icon: IconColumns,
    key: 'pro_con',
    fallback: 'PRO / CON',
    content: '✅ PRO\n• \n• \n\n❌ CON\n• \n• ',
  },
  {
    type: 'text',
    icon: IconListChecks,
    key: 'checklist',
    fallback: 'CHECKLIST',
    content: '☐ Task 1\n☐ Task 2\n☐ Task 3\n☐ Task 4',
  },
  {
    type: 'text',
    icon: IconQuote,
    key: 'quote',
    fallback: 'QUOTE',
    content: '"Your quote here"\n\n— Author Name',
  },
  {
    type: 'text',
    icon: IconGitBranch,
    key: 'timeline',
    fallback: 'TIMELINE',
    content: '→ Step 1: \n→ Step 2: \n→ Step 3: \n→ Step 4: ',
  },
] as const;

export function AddBlockPopup({ onClose }: AddBlockPopupProps) {
  const { t } = useTranslation();
  const activeDocument = useComposeStore((s) => s.activeDocument);
  const blocks = useComposeStore((s) => s.blocks);
  const addBlock = useComposeStore((s) => s.addBlock);
  const zoom = useComposeStore((s) => s.zoom);
  const panOffset = useComposeStore((s) => s.panOffset);

  const handleAdd = useCallback(
    (blockType: string) => {
      if (!activeDocument) return;

      // Place new block at center of viewport (approximately)
      const lastBlock = blocks[blocks.length - 1];
      const x = lastBlock ? lastBlock.x + 40 : (-panOffset.x + 200) / zoom;
      const y = lastBlock ? lastBlock.y + lastBlock.height + 30 : (-panOffset.y + 100) / zoom;

      let content: string | null = null;
      if (blockType === 'text') content = '';
      if (blockType === 'code') content = '';
      if (blockType === 'heading') content = t('compose.untitled');
      if (blockType === 'callout') content = '';
      if (blockType === 'separator') content = null;
      if (blockType === 'equation') content = 'E = mc^2';
      if (blockType === 'chart') content = 'A,10\nB,20\nC,15\nD,25';

      addBlock(activeDocument.id, blockType, content, Math.round(x), Math.round(y));
      onClose();
    },
    [activeDocument, blocks, addBlock, zoom, panOffset, onClose, t],
  );

  const handleAddTemplate = useCallback(
    (blockType: string, templateContent: string) => {
      if (!activeDocument) return;
      const lastBlock = blocks[blocks.length - 1];
      const x = lastBlock ? lastBlock.x + 40 : (-panOffset.x + 200) / zoom;
      const y = lastBlock ? lastBlock.y + lastBlock.height + 30 : (-panOffset.y + 100) / zoom;
      addBlock(activeDocument.id, blockType, templateContent, Math.round(x), Math.round(y));
      onClose();
    },
    [activeDocument, blocks, addBlock, zoom, panOffset, onClose],
  );

  const handleOverlayClick = useCallback(
    (e: React.MouseEvent) => {
      if (e.target === e.currentTarget) onClose();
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
          {TEMPLATE_BLOCKS.map(({ type, icon: Icon, key, fallback, content }) => (
            <button
              key={key}
              className="cn-add-block-popup__item"
              onClick={() => handleAddTemplate(type, content)}
            >
              <Icon size={18} />
              <span className="cn-add-block-popup__item-label">{t(`compose.templates.${key}`, fallback)}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
