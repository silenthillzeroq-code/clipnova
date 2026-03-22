import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  IconArrowLeft,
  IconCamera,
  IconCheckSquare,
  IconClock,
  IconColumns,
  IconDownload,
  IconLayoutList,
  IconListTree,
  IconMinus,
  IconPanelRight,
  IconPlus,
  IconSplit,
  IconTable,
} from '../common/BrutalIcons';
import { useComposeStore } from '../../store/composeStore';
import {
  blocksToHtml,
  blocksToMarkdown,
  blocksToPlainText,
  copyRichText,
  downloadString,
} from '../../lib/composeExport';
import {
  buildComposeListRows,
  getDefaultComposeBlockWidth,
} from '../../lib/composeListLayout';
import {
  buildComposeRowTemplateSpecs,
  type ComposeRowTemplateId,
} from '../../lib/composeRowTemplates';
import { AddBlockPopup } from './AddBlockPopup';
import { VersionHistory } from './VersionHistory';
import './ComposeToolbar.css';

interface ComposeToolbarProps {
  showPreview: boolean;
  onTogglePreview: () => void;
}

export function ComposeToolbar({ showPreview, onTogglePreview }: ComposeToolbarProps) {
  const { t } = useTranslation();

  const activeDocument = useComposeStore((s) => s.activeDocument);
  const blocks = useComposeStore((s) => s.blocks);
  const deselectDocument = useComposeStore((s) => s.deselectDocument);
  const renameDocument = useComposeStore((s) => s.renameDocument);
  const createSnapshot = useComposeStore((s) => s.createSnapshot);
  const appendRowFromSpecs = useComposeStore((s) => s.appendRowFromSpecs);
  const insertBlocksAtTarget = useComposeStore((s) => s.insertBlocksAtTarget);
  const pushUndo = useComposeStore((s) => s.pushUndo);

  const [showAddBlock, setShowAddBlock] = useState(false);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [showSnapshots, setShowSnapshots] = useState(false);
  const [showExport, setShowExport] = useState(false);

  const rowCount = useMemo(() => buildComposeListRows(blocks).length, [blocks]);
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

  useEffect(() => {
    const handleOpenAddBlock = () => setShowAddBlock(true);
    document.addEventListener('compose:add-block', handleOpenAddBlock);
    return () => document.removeEventListener('compose:add-block', handleOpenAddBlock);
  }, []);

  const handleBack = useCallback(() => {
    deselectDocument();
  }, [deselectDocument]);

  const handleStartRename = useCallback(() => {
    if (!activeDocument) {
      return;
    }
    setTitleDraft(activeDocument.title);
    setIsEditingTitle(true);
  }, [activeDocument]);

  const handleFinishRename = useCallback(() => {
    if (!activeDocument || !titleDraft.trim()) {
      setIsEditingTitle(false);
      return;
    }
    void renameDocument(activeDocument.id, titleDraft.trim());
    setIsEditingTitle(false);
  }, [activeDocument, renameDocument, titleDraft]);

  const handleTitleKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      if (event.key === 'Enter') {
        handleFinishRename();
      }
      if (event.key === 'Escape') {
        setIsEditingTitle(false);
      }
    },
    [handleFinishRename],
  );

  const handleSnapshot = useCallback(() => {
    if (!activeDocument) {
      return;
    }
    const name = t('compose.manual_save_name', {
      time: new Date().toLocaleString(),
      defaultValue: `Manual save ${new Date().toLocaleString()}`,
    });
    void createSnapshot(name);
  }, [activeDocument, createSnapshot, t]);

  const createPresetRow = useCallback(
    async (columns: number, blockType: string = 'text') => {
      if (!activeDocument) {
        return;
      }

      pushUndo();
      await appendRowFromSpecs(
        Array.from({ length: columns }, () => ({
          blockType,
          content: blockType === 'separator' ? null : '',
          width: blockType === 'separator'
            ? getDefaultComposeBlockWidth('separator')
            : Math.max(240, Math.floor(960 / columns)),
        })),
      );
    },
    [activeDocument, appendRowFromSpecs, pushUndo],
  );

  const createTemplateRow = useCallback(
    async (templateId: ComposeRowTemplateId) => {
      if (!activeDocument) {
        return;
      }

      pushUndo();
      const specs = buildComposeRowTemplateSpecs(templateId, rowTemplateLabels);
      if (specs.length === 0) {
        return;
      }

      await appendRowFromSpecs(
        specs.map((spec) => ({
          blockType: spec.blockType,
          content: spec.content,
          width: spec.width ?? getDefaultComposeBlockWidth(spec.blockType),
        })),
      );
    },
    [activeDocument, appendRowFromSpecs, pushUndo, rowTemplateLabels],
  );

  const handleInsertToc = useCallback(async () => {
    const headings = blocks.filter((block) => block.block_type === 'heading');
    if (headings.length === 0) {
      return;
    }

    pushUndo();
    const tocLines = headings.map((heading) => {
      const text = (heading.content || '').replace(/^#{1,6}\s+/, '').trim();
      const level = (heading.content || '').match(/^#{1,6}/)?.[0].length || 1;
      const indent = '  '.repeat(level - 1);
      return `${indent}- [${text}]()`;
    });

    await insertBlocksAtTarget(
      { kind: 'row', rowIndex: 0 },
      [
        {
          blockType: 'text',
          content: `**Table of Contents**\n\n${tocLines.join('\n')}`,
          width: getDefaultComposeBlockWidth('text'),
        },
      ],
    );
  }, [blocks, insertBlocksAtTarget, pushUndo]);

  return (
    <>
      <div className="cn-compose-toolbar">
        <button
          className="cn-compose-toolbar__btn"
          onClick={handleBack}
          title={t('compose.back_to_list')}
        >
          <IconArrowLeft size={14} />
        </button>

        <div className="cn-compose-toolbar__breadcrumb">
          <span className="cn-compose-toolbar__breadcrumb-root">{t('compose.title')}</span>
          <span className="cn-compose-toolbar__breadcrumb-sep">{'>'}</span>
          {isEditingTitle ? (
            <input
              className="cn-compose-toolbar__title-input"
              value={titleDraft}
              onChange={(event) => setTitleDraft(event.target.value)}
              onBlur={handleFinishRename}
              onKeyDown={handleTitleKeyDown}
              autoFocus
            />
          ) : (
            <span
              className="cn-compose-toolbar__breadcrumb-doc"
              onDoubleClick={handleStartRename}
              title={t('compose.edit_title')}
            >
              {activeDocument?.title || t('compose.untitled')}
            </span>
          )}
        </div>

        <div className="cn-compose-toolbar__divider" />

        <button
          className="cn-compose-toolbar__btn cn-compose-toolbar__btn--accent"
          onClick={() => setShowAddBlock(true)}
          title={t('compose.add_block')}
        >
          <IconPlus size={14} />
          <span>{t('compose.add_block')}</span>
        </button>

        <button
          className="cn-compose-toolbar__btn"
          onClick={() => {
            void createPresetRow(1, 'separator');
          }}
          title={t('compose.block_types.separator')}
        >
          <IconMinus size={14} />
          <span>{t('compose.block_types.separator')}</span>
        </button>

        <button
          className="cn-compose-toolbar__btn"
          onClick={() => {
            void createPresetRow(2);
          }}
          title={t('compose.quick_two_columns')}
        >
          <IconColumns size={14} />
          <span>{t('compose.quick_two_columns')}</span>
        </button>

        <button
          className="cn-compose-toolbar__btn"
          onClick={() => {
            void createPresetRow(3);
          }}
          title={t('compose.quick_three_columns')}
        >
          <IconColumns size={14} />
          <span>{t('compose.quick_three_columns')}</span>
        </button>

        <button
          className="cn-compose-toolbar__btn"
          onClick={() => {
            void createPresetRow(4);
          }}
          title={t('compose.quick_four_columns')}
        >
          <IconColumns size={14} />
          <span>{t('compose.quick_four_columns')}</span>
        </button>

        <button
          className="cn-compose-toolbar__btn"
          onClick={() => {
            void createPresetRow(1, 'table');
          }}
          title={t('compose.block_types.table')}
        >
          <IconTable size={14} />
          <span>{t('compose.block_types.table')}</span>
        </button>

        <button
          className="cn-compose-toolbar__btn"
          onClick={() => {
            void createTemplateRow('comparison');
          }}
          title={t('compose.row_templates.comparison')}
        >
          <IconSplit size={14} />
          <span>{t('compose.row_templates.comparison')}</span>
        </button>

        <button
          className="cn-compose-toolbar__btn"
          onClick={() => {
            void createTemplateRow('checklist');
          }}
          title={t('compose.row_templates.checklist')}
        >
          <IconCheckSquare size={14} />
          <span>{t('compose.row_templates.checklist')}</span>
        </button>

        <button
          className="cn-compose-toolbar__btn"
          onClick={() => {
            void createTemplateRow('notes_grid');
          }}
          title={t('compose.row_templates.notes_grid')}
        >
          <IconLayoutList size={14} />
          <span>{t('compose.row_templates.notes_grid')}</span>
        </button>

        <button
          className="cn-compose-toolbar__btn"
          onClick={() => {
            void handleInsertToc();
          }}
          title={t('tooltips.generate_toc')}
        >
          <IconListTree size={14} />
        </button>

        <button
          className="cn-compose-toolbar__btn"
          onClick={handleSnapshot}
          title={t('compose.snapshot')}
        >
          <IconCamera size={14} />
        </button>

        <button
          className="cn-compose-toolbar__btn"
          onClick={() => setShowSnapshots(true)}
          title={t('tooltips.version_history')}
        >
          <IconClock size={14} />
        </button>

        {showSnapshots && <VersionHistory onClose={() => setShowSnapshots(false)} />}

        <div className="cn-compose-toolbar__spacer" />

        <span className="cn-compose-toolbar__info">
          {t('compose.workspace_summary', { blocks: blocks.length, rows: rowCount })}
        </span>

        <div className="cn-compose-toolbar__divider" />

        <div className="cn-compose-toolbar__dropdown-wrapper">
          <button
            className={`cn-compose-toolbar__btn${showExport ? ' cn-compose-toolbar__btn--active' : ''}`}
            onClick={() => setShowExport((prev) => !prev)}
            title={t('actions.export', 'EXPORT')}
          >
            <IconDownload size={14} />
            <span>{t('actions.export', 'EXPORT')}</span>
          </button>
          {showExport && (
            <div className="cn-compose-toolbar__export-menu">
              <button
                className="cn-compose-toolbar__export-item"
                onClick={() => {
                  downloadString(
                    blocksToMarkdown(blocks, activeDocument?.title),
                    `${activeDocument?.title || 'document'}.md`,
                    'text/markdown',
                  );
                  setShowExport(false);
                }}
              >
                {t('compose.export_markdown')}
              </button>
              <button
                className="cn-compose-toolbar__export-item"
                onClick={() => {
                  downloadString(
                    blocksToPlainText(blocks, activeDocument?.title),
                    `${activeDocument?.title || 'document'}.txt`,
                    'text/plain',
                  );
                  setShowExport(false);
                }}
              >
                {t('compose.export_plain_text')}
              </button>
              <button
                className="cn-compose-toolbar__export-item"
                onClick={() => {
                  downloadString(
                    blocksToHtml(blocks, activeDocument?.title),
                    `${activeDocument?.title || 'document'}.html`,
                    'text/html',
                  );
                  setShowExport(false);
                }}
              >
                {t('compose.export_html')}
              </button>
              <div className="cn-compose-toolbar__export-divider" />
              <button
                className="cn-compose-toolbar__export-item"
                onClick={async () => {
                  await copyRichText(blocks, activeDocument?.title);
                  setShowExport(false);
                }}
              >
                {t('compose.copy_all_rich')}
              </button>
              <div className="cn-compose-toolbar__export-divider" />
              <button
                className="cn-compose-toolbar__export-item"
                onClick={async () => {
                  const PptxGenJS = (await import('pptxgenjs')).default;
                  const pptx = new PptxGenJS();
                  pptx.layout = 'LAYOUT_WIDE';
                  const sorted = buildComposeListRows(blocks).flatMap((row) => row.blocks);
                  for (const block of sorted) {
                    if (block.block_type === 'separator') {
                      continue;
                    }

                    const slide = pptx.addSlide();
                    if (block.block_type === 'heading') {
                      slide.addText(block.content || '', {
                        x: 0.5,
                        y: 0.5,
                        fontSize: 28,
                        bold: true,
                        color: '333333',
                      });
                    } else if (block.block_type === 'code') {
                      slide.addText(block.content || '', {
                        x: 0.5,
                        y: 0.5,
                        w: '90%',
                        h: '80%',
                        fontSize: 12,
                        fontFace: 'Courier New',
                        color: '444444',
                      });
                    } else {
                      slide.addText(block.content || '', {
                        x: 0.5,
                        y: 0.5,
                        w: '90%',
                        h: '80%',
                        fontSize: 16,
                        color: '333333',
                      });
                    }
                  }

                  await pptx.writeFile({
                    fileName: `${activeDocument?.title || 'compose'}.pptx`,
                  });
                  setShowExport(false);
                }}
              >
                {t('compose.export_powerpoint')}
              </button>
            </div>
          )}
        </div>

        <button
          className={`cn-compose-toolbar__btn${showPreview ? ' cn-compose-toolbar__btn--active' : ''}`}
          onClick={onTogglePreview}
          title={t('tooltips.preview')}
        >
          <IconPanelRight size={14} />
        </button>
      </div>

      {showAddBlock && <AddBlockPopup onClose={() => setShowAddBlock(false)} />}
    </>
  );
}
