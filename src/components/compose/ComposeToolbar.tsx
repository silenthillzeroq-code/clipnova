import { useCallback, useEffect, useMemo, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { useTranslation } from 'react-i18next';
import {
  IconArrowLeft,
  IconBookOpen,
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
  IconPresentation,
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
  printHtmlDocument,
  presentationSlidesToHtmlHandout,
  presentationSlidesToMarkdownHandout,
  presentationSlidesToPlainTextNotes,
} from '../../lib/composeExport';
import {
  buildComposeListRows,
  getDefaultComposeBlockWidth,
} from '../../lib/composeListLayout';
import {
  applyComposePresentationSlideNotes,
  buildComposePresentationSlides,
  getComposePresentationBlockWidth,
  stripComposeMarkdown,
} from '../../lib/composePresentation';
import {
  resolveComposeMediaCaption,
  resolveComposeMediaInlineImage,
  stripComposeMediaText,
} from '../../lib/composeMedia';
import {
  buildComposeRowTemplateSpecs,
  type ComposeRowTemplateId,
} from '../../lib/composeRowTemplates';
import {
  buildComposeSlideTemplateSpecs,
  type ComposeSlideTemplateId,
} from '../../lib/composeSlideTemplates';
import { getComposePresentationThemeSpec } from '../../lib/composePresentationTheme';
import type { ComposeBlock } from '../../lib/types';
import { AddBlockPopup } from './AddBlockPopup';
import { PresentationNotesDialog } from './PresentationNotesDialog';
import { VersionHistory } from './VersionHistory';
import './ComposeToolbar.css';

interface ComposeToolbarProps {
  showPreview: boolean;
  onTogglePreview: () => void;
}

type ComposeToolbarMenuId = 'layout' | 'slides' | 'templates' | 'document' | 'export' | null;

function sanitizeComposeExportText(value: string | null): string {
  return stripComposeMarkdown(value || '') || ' ';
}

function getComposeExportText(block: ComposeBlock): string {
  if (block.block_type === 'media') {
    return stripComposeMediaText(block.content) || ' ';
  }

  return sanitizeComposeExportText(block.content);
}

function getComposeExportCaption(block: ComposeBlock): string {
  if (block.block_type !== 'media') {
    return '';
  }

  return resolveComposeMediaCaption(block.meta);
}

async function resolveComposeExportImage(block: ComposeBlock): Promise<string | null> {
  if (block.block_type === 'media') {
    const inlineMediaImage = resolveComposeMediaInlineImage(block.meta);
    if (inlineMediaImage) {
      return inlineMediaImage;
    }
  }

  const trimmed = (block.content || '').trim();
  if (block.block_type !== 'media' && trimmed.startsWith('data:image/')) {
    return trimmed;
  }

  const clipId = trimmed.startsWith('file://')
    ? trimmed.replace('file://', '')
    : block.source_clip_id;

  if (!clipId) {
    return null;
  }

  try {
    return await invoke<string>('get_image_original', { id: clipId });
  } catch {
    try {
      return await invoke<string>('get_image_thumbnail', { id: clipId });
    } catch {
      return null;
    }
  }
}

export function ComposeToolbar({ showPreview, onTogglePreview }: ComposeToolbarProps) {
  const { t } = useTranslation();

  const activeDocument = useComposeStore((s) => s.activeDocument);
  const blocks = useComposeStore((s) => s.blocks);
  const selectedBlockId = useComposeStore((s) => s.selectedBlockId);
  const deselectDocument = useComposeStore((s) => s.deselectDocument);
  const renameDocument = useComposeStore((s) => s.renameDocument);
  const createSnapshot = useComposeStore((s) => s.createSnapshot);
  const appendRowFromSpecs = useComposeStore((s) => s.appendRowFromSpecs);
  const insertBlocksAtTarget = useComposeStore((s) => s.insertBlocksAtTarget);
  const pushUndo = useComposeStore((s) => s.pushUndo);
  const updateBlock = useComposeStore((s) => s.updateBlock);
  const activePresentationTheme = useComposeStore((s) => s.activePresentationTheme);

  const [showAddBlock, setShowAddBlock] = useState(false);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [showSnapshots, setShowSnapshots] = useState(false);
  const [showPresentationNotes, setShowPresentationNotes] = useState(false);
  const [openMenu, setOpenMenu] = useState<ComposeToolbarMenuId>(null);

  const rowCount = useMemo(() => buildComposeListRows(blocks).length, [blocks]);
  const presentationSlides = useMemo(
    () => buildComposePresentationSlides(blocks),
    [blocks],
  );
  const headingCount = useMemo(
    () => blocks.filter((block) => block.block_type === 'heading').length,
    [blocks],
  );
  const selectedPresentationSlideKey = useMemo(() => {
    if (!selectedBlockId) {
      return presentationSlides[0]?.key ?? null;
    }

    return presentationSlides.find((slide) => slide.blocks.some((block) => block.id === selectedBlockId))?.key
      ?? presentationSlides[0]?.key
      ?? null;
  }, [presentationSlides, selectedBlockId]);
  const isPresentationDocument = activeDocument?.template === 'presentation';
  const documentTemplateLabel = useMemo(() => {
    const templateId = activeDocument?.template;
    if (!templateId || templateId === 'blank') {
      return null;
    }

    return t(`compose.templates.${templateId}`, templateId.toUpperCase());
  }, [activeDocument?.template, t]);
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
  const presentationExportLabels = useMemo(
    () => ({
      slide: t('compose.export_slide_prefix'),
      slideContent: t('compose.slide_content'),
      presenterNotes: t('compose.presenter_notes'),
      noPresenterNotes: t('compose.no_presenter_notes'),
    }),
    [t],
  );

  const exportPowerPoint = useCallback(async () => {
    const PptxGenJS = (await import('pptxgenjs')).default;
    const pptx = new PptxGenJS();
    pptx.layout = 'LAYOUT_WIDE';
    const theme = getComposePresentationThemeSpec(activePresentationTheme);

    if (isPresentationDocument) {
      for (const slideSpec of presentationSlides) {
        const slide = pptx.addSlide();
        slide.background = { color: theme.background };
        const marginX = 0.55;
        const marginY = 0.65;
        const gap = 0.28;
        const contentWidth = 12.23;
        const contentHeight = 5.95;
        let offsetX = marginX;

        for (const block of slideSpec.blocks) {
          const widthRatio = getComposePresentationBlockWidth(block) / Math.max(slideSpec.totalWidth, 1);
          const blockWidth = Math.max(1.6, contentWidth * widthRatio - gap);
          const blockText = getComposeExportText(block);
          const blockCaption = getComposeExportCaption(block);

          if (block.block_type === 'image' || block.block_type === 'media') {
            const imageData = await resolveComposeExportImage(block);
            const imageHeight = block.block_type === 'media' && (blockCaption || blockText.trim())
              ? Math.max(2.3, contentHeight * 0.62)
              : contentHeight;

            if (imageData) {
              slide.addImage({
                data: imageData,
                x: offsetX,
                y: marginY,
                w: blockWidth,
                h: imageHeight,
              });
            }

            if (block.block_type === 'media') {
              const noteTop = marginY + (imageData ? imageHeight + 0.18 : 0);
              if (blockCaption) {
                slide.addText(blockCaption, {
                  x: offsetX,
                  y: noteTop,
                  w: blockWidth,
                  h: 0.34,
                  fontSize: 11,
                  bold: true,
                  color: theme.text,
                });
              }
              if (blockText.trim()) {
                slide.addText(blockText, {
                  x: offsetX,
                  y: noteTop + (blockCaption ? 0.42 : 0),
                  w: blockWidth,
                  h: Math.max(0.9, contentHeight - (imageData ? imageHeight : 0) - (blockCaption ? 0.42 : 0)),
                  fontSize: 13,
                  color: theme.text,
                  valign: 'top',
                  margin: 0.04,
                });
              }
            } else if (!imageData) {
              slide.addText(t('compose.block_types.image'), {
                x: offsetX,
                y: marginY + 2.5,
                w: blockWidth,
                h: 0.5,
                fontSize: 16,
                bold: true,
                color: theme.muted,
                align: 'center',
              });
            }
          } else if (block.block_type === 'heading') {
            slide.addText(blockText, {
              x: offsetX,
              y: marginY,
              w: blockWidth,
              h: 0.9,
              fontSize: 24,
              bold: true,
              color: theme.text,
                valign: 'middle',
            });
          } else if (block.block_type === 'code') {
            slide.addText(block.content || '', {
              x: offsetX,
              y: marginY,
              w: blockWidth,
              h: contentHeight,
              fontSize: 11,
              fontFace: 'Courier New',
              color: theme.text,
              breakLine: false,
              margin: 0.08,
              fill: { color: theme.codeBackground },
              line: { color: theme.border, pt: 1 },
            });
          } else if (block.block_type === 'link') {
            slide.addText(block.content || '', {
              x: offsetX,
              y: marginY,
              w: blockWidth,
              h: 0.9,
              fontSize: 16,
              color: theme.link,
              underline: { color: theme.link },
            });
          } else {
            slide.addText(blockText, {
              x: offsetX,
              y: marginY,
              w: blockWidth,
              h: contentHeight,
              fontSize: 16,
              color: theme.text,
              valign: 'top',
              margin: 0.08,
            });
          }

          offsetX += blockWidth + gap;
        }

        slide.addText(`${slideSpec.rowIndex + 1}`, {
          x: 12.3,
          y: 0.18,
          w: 0.35,
          h: 0.25,
          fontSize: 8,
          color: theme.muted,
          align: 'right',
        });
      }
    } else {
      const sorted = buildComposeListRows(blocks).flatMap((row) => row.blocks);
      for (const block of sorted) {
        if (block.block_type === 'separator') {
          continue;
        }

        const slide = pptx.addSlide();
        slide.background = { color: theme.background };
        if (block.block_type === 'image' || block.block_type === 'media') {
          const imageData = await resolveComposeExportImage(block);
          if (imageData) {
            if (block.block_type === 'media') {
              slide.addImage({ data: imageData, x: 0.55, y: 0.55, w: 12.2, h: 4.35 });
            } else {
              slide.addImage({ data: imageData, x: 0.55, y: 0.55, w: 12.2, h: 6.1 });
              continue;
            }
          }
        }

        if (block.block_type === 'heading') {
          slide.addText(getComposeExportText(block), {
            x: 0.5,
            y: 0.5,
            w: '90%',
            h: 0.9,
            fontSize: 28,
            bold: true,
            color: theme.text,
          });
        } else if (block.block_type === 'code') {
          slide.addText(block.content || '', {
            x: 0.5,
            y: 0.5,
            w: '90%',
            h: '80%',
            fontSize: 12,
            fontFace: 'Courier New',
            color: theme.text,
            breakLine: false,
            margin: 0.08,
            fill: { color: theme.codeBackground },
            line: { color: theme.border, pt: 1 },
          });
        } else if (block.block_type === 'media') {
          const caption = getComposeExportCaption(block);
          const blockText = getComposeExportText(block);
          const textTop = caption ? 5.1 : 4.9;

          if (caption) {
            slide.addText(caption, {
              x: 0.55,
              y: 4.95,
              w: 12.2,
              h: 0.32,
              fontSize: 12,
              bold: true,
              color: theme.text,
            });
          }

          if (blockText.trim()) {
            slide.addText(blockText, {
              x: 0.55,
              y: textTop,
              w: 12.2,
              h: 1.35,
              fontSize: 14,
              color: theme.text,
              valign: 'top',
              margin: 0.04,
            });
          }
        } else {
          slide.addText(getComposeExportText(block), {
            x: 0.5,
            y: 0.5,
            w: '90%',
            h: '80%',
            fontSize: 16,
            color: theme.text,
          });
        }
      }
    }

    await pptx.writeFile({
      fileName: `${activeDocument?.title || 'compose'}.pptx`,
    });
  }, [activeDocument?.title, activePresentationTheme, blocks, isPresentationDocument, presentationSlides, t]);

  useEffect(() => {
    const handleOpenAddBlock = () => setShowAddBlock(true);
    document.addEventListener('compose:add-block', handleOpenAddBlock);
    return () => document.removeEventListener('compose:add-block', handleOpenAddBlock);
  }, []);

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) {
        setOpenMenu(null);
        return;
      }

      if (target.closest('.cn-compose-toolbar__menu-group')) {
        return;
      }

      setOpenMenu(null);
    };

    window.addEventListener('mousedown', handlePointerDown);
    return () => window.removeEventListener('mousedown', handlePointerDown);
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

  const handleSavePresentationNotes = useCallback(async (
    notesBySlideKey: Record<string, string>,
  ) => {
    const changedBlocks = presentationSlides.flatMap((slide) => {
      const nextBlocks = applyComposePresentationSlideNotes(
        slide.blocks,
        notesBySlideKey[slide.key] ?? '',
      );

      return nextBlocks.filter((nextBlock) => {
        const currentBlock = slide.blocks.find((block) => block.id === nextBlock.id);
        return currentBlock && currentBlock.meta !== nextBlock.meta;
      });
    });

    if (changedBlocks.length === 0) {
      return;
    }

    pushUndo();
    for (const block of changedBlocks) {
      await updateBlock(block);
    }
  }, [presentationSlides, pushUndo, updateBlock]);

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

  const createSlideTemplateRow = useCallback(
    async (templateId: ComposeSlideTemplateId) => {
      if (!activeDocument) {
        return;
      }

      pushUndo();
      const specs = buildComposeSlideTemplateSpecs(templateId, slideTemplateLabels);
      if (specs.length === 0) {
        return;
      }

      await appendRowFromSpecs(
        specs.map((spec) => ({
          blockType: spec.blockType,
          content: spec.content,
          meta: spec.meta,
          sourceClipId: spec.sourceClipId ?? null,
          width: spec.width ?? getDefaultComposeBlockWidth(spec.blockType),
          height: spec.height,
          pinnedClipIds: spec.pinnedClipIds ?? null,
        })),
      );
    },
    [activeDocument, appendRowFromSpecs, pushUndo, slideTemplateLabels],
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

  const runMenuAction = useCallback((action: () => void | Promise<void>) => {
    void Promise.resolve(action()).finally(() => {
      setOpenMenu(null);
    });
  }, []);

  const layoutMenuItems = useMemo(
    () => ([
      {
        key: 'separator',
        icon: IconMinus,
        label: t('compose.block_types.separator'),
        onSelect: () => createPresetRow(1, 'separator'),
      },
      {
        key: 'two-columns',
        icon: IconColumns,
        label: t('compose.quick_two_columns'),
        onSelect: () => createPresetRow(2),
      },
      {
        key: 'three-columns',
        icon: IconColumns,
        label: t('compose.quick_three_columns'),
        onSelect: () => createPresetRow(3),
      },
      {
        key: 'four-columns',
        icon: IconColumns,
        label: t('compose.quick_four_columns'),
        onSelect: () => createPresetRow(4),
      },
      {
        key: 'table',
        icon: IconTable,
        label: t('compose.block_types.table'),
        onSelect: () => createPresetRow(1, 'table'),
      },
      {
        key: 'toc',
        icon: IconListTree,
        label: t('tooltips.generate_toc'),
        disabled: headingCount === 0,
        onSelect: handleInsertToc,
      },
    ]),
    [createPresetRow, handleInsertToc, headingCount, t],
  );

  const templateMenuItems = useMemo(
    () => ([
      {
        key: 'comparison',
        icon: IconSplit,
        label: t('compose.row_templates.comparison'),
        onSelect: () => createTemplateRow('comparison'),
      },
      {
        key: 'checklist',
        icon: IconCheckSquare,
        label: t('compose.row_templates.checklist'),
        onSelect: () => createTemplateRow('checklist'),
      },
      {
        key: 'notes-grid',
        icon: IconLayoutList,
        label: t('compose.row_templates.notes_grid'),
        onSelect: () => createTemplateRow('notes_grid'),
      },
    ]),
    [createTemplateRow, t],
  );

  const slideMenuItems = useMemo(
    () => ([
      {
        key: 'title-body',
        icon: IconLayoutList,
        label: t('compose.slide_templates.title_body'),
        onSelect: () => createSlideTemplateRow('title_body'),
      },
      {
        key: 'media-left',
        icon: IconPanelRight,
        label: t('compose.slide_templates.media_left'),
        onSelect: () => createSlideTemplateRow('media_left'),
      },
      {
        key: 'media-right',
        icon: IconPanelRight,
        label: t('compose.slide_templates.media_right'),
        onSelect: () => createSlideTemplateRow('media_right'),
      },
      {
        key: 'compare',
        icon: IconSplit,
        label: t('compose.slide_templates.compare'),
        onSelect: () => createSlideTemplateRow('compare'),
      },
      {
        key: 'quote',
        icon: IconBookOpen,
        label: t('compose.slide_templates.quote'),
        onSelect: () => createSlideTemplateRow('quote'),
      },
    ]),
    [createSlideTemplateRow, t],
  );

  const documentMenuItems = useMemo(
    () => ([
      ...(isPresentationDocument
        ? [{
            key: 'presenter-notes',
            icon: IconBookOpen,
            label: t('compose.presenter_notes'),
            onSelect: () => setShowPresentationNotes(true),
          }]
        : []),
      {
        key: 'snapshot',
        icon: IconCamera,
        label: t('compose.snapshot'),
        onSelect: handleSnapshot,
      },
      {
        key: 'versions',
        icon: IconClock,
        label: t('tooltips.version_history'),
        onSelect: () => setShowSnapshots(true),
      },
    ]),
    [handleSnapshot, isPresentationDocument, t],
  );

  return (
    <>
      <div className="cn-compose-toolbar">
        <div className="cn-compose-toolbar__primary">
          <button
            className="cn-compose-toolbar__btn"
            onClick={handleBack}
            title={t('compose.back_to_list')}
            type="button"
          >
            <IconArrowLeft size={14} />
          </button>

          <div className="cn-compose-toolbar__breadcrumb">
            <span className="cn-compose-toolbar__breadcrumb-root">{t('compose.title')}</span>
            <span className="cn-compose-toolbar__breadcrumb-sep">{'>'}</span>
            {documentTemplateLabel && (
              <>
                <span className="cn-compose-toolbar__breadcrumb-sep">{'>'}</span>
                <span className="cn-compose-toolbar__template-badge">
                  {isPresentationDocument && <IconPresentation size={12} />}
                  <span>{documentTemplateLabel}</span>
                </span>
              </>
            )}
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
        </div>

        <div className="cn-compose-toolbar__actions">
            <button
              className="cn-compose-toolbar__btn cn-compose-toolbar__btn--accent"
              onClick={() => setShowAddBlock(true)}
              title={t('compose.add_block')}
              type="button"
            >
              <IconPlus size={14} />
              <span className="cn-compose-toolbar__btn-text">{t('compose.add_block')}</span>
            </button>

            {isPresentationDocument && (
              <div className="cn-compose-toolbar__menu-group">
                <button
                  className={`cn-compose-toolbar__btn${openMenu === 'slides' ? ' cn-compose-toolbar__btn--active' : ''}`}
                  onClick={() => setOpenMenu((prev) => (prev === 'slides' ? null : 'slides'))}
                  title={t('compose.toolbar.slides')}
                  type="button"
                >
                  <IconPresentation size={14} />
                  <span className="cn-compose-toolbar__btn-text">{t('compose.toolbar.slides')}</span>
                </button>
                {openMenu === 'slides' && (
                  <div className="cn-compose-toolbar__menu">
                    {slideMenuItems.map(({ key, icon: Icon, label, onSelect }) => (
                      <button
                        key={key}
                        className="cn-compose-toolbar__menu-item"
                        onClick={() => runMenuAction(onSelect)}
                        type="button"
                      >
                        <Icon size={13} />
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

          <div className="cn-compose-toolbar__menu-group">
            <button
              className={`cn-compose-toolbar__btn${openMenu === 'layout' ? ' cn-compose-toolbar__btn--active' : ''}`}
              onClick={() => setOpenMenu((prev) => (prev === 'layout' ? null : 'layout'))}
              title={t('compose.toolbar.layout')}
              type="button"
              >
                <IconColumns size={14} />
                <span className="cn-compose-toolbar__btn-text">{t('compose.toolbar.layout')}</span>
              </button>
            {openMenu === 'layout' && (
              <div className="cn-compose-toolbar__menu">
                {layoutMenuItems.map(({ key, icon: Icon, label, onSelect, disabled }) => (
                  <button
                    key={key}
                    className="cn-compose-toolbar__menu-item"
                    onClick={() => runMenuAction(onSelect)}
                    disabled={disabled}
                    type="button"
                  >
                    <Icon size={13} />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="cn-compose-toolbar__menu-group">
            <button
              className={`cn-compose-toolbar__btn${openMenu === 'templates' ? ' cn-compose-toolbar__btn--active' : ''}`}
              onClick={() => setOpenMenu((prev) => (prev === 'templates' ? null : 'templates'))}
              title={t('compose.toolbar.templates')}
              type="button"
              >
                <IconLayoutList size={14} />
                <span className="cn-compose-toolbar__btn-text">{t('compose.toolbar.templates')}</span>
              </button>
            {openMenu === 'templates' && (
              <div className="cn-compose-toolbar__menu">
                {templateMenuItems.map(({ key, icon: Icon, label, onSelect }) => (
                  <button
                    key={key}
                    className="cn-compose-toolbar__menu-item"
                    onClick={() => runMenuAction(onSelect)}
                    type="button"
                  >
                    <Icon size={13} />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="cn-compose-toolbar__menu-group">
            <button
              className={`cn-compose-toolbar__btn${openMenu === 'document' ? ' cn-compose-toolbar__btn--active' : ''}`}
              onClick={() => setOpenMenu((prev) => (prev === 'document' ? null : 'document'))}
              title={t('compose.toolbar.document')}
              type="button"
              >
                <IconClock size={14} />
                <span className="cn-compose-toolbar__btn-text">{t('compose.toolbar.document')}</span>
              </button>
            {openMenu === 'document' && (
              <div className="cn-compose-toolbar__menu">
                {documentMenuItems.map(({ key, icon: Icon, label, onSelect }) => (
                  <button
                    key={key}
                    className="cn-compose-toolbar__menu-item"
                    onClick={() => runMenuAction(onSelect)}
                    type="button"
                  >
                    <Icon size={13} />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {showSnapshots && <VersionHistory onClose={() => setShowSnapshots(false)} />}
        {showPresentationNotes && isPresentationDocument && (
          <PresentationNotesDialog
            slides={presentationSlides}
            initialSlideKey={selectedPresentationSlideKey}
            onClose={() => setShowPresentationNotes(false)}
            onSave={handleSavePresentationNotes}
          />
        )}

        <div className="cn-compose-toolbar__meta">
          <span className="cn-compose-toolbar__info">
            {t(
              isPresentationDocument
                ? 'compose.workspace_summary_presentation'
                : 'compose.workspace_summary',
              {
                blocks: blocks.length,
                rows: isPresentationDocument ? presentationSlides.length : rowCount,
              },
            )}
          </span>

          <div className="cn-compose-toolbar__menu-group">
            <button
              className={`cn-compose-toolbar__btn${openMenu === 'export' ? ' cn-compose-toolbar__btn--active' : ''}`}
              onClick={() => setOpenMenu((prev) => (prev === 'export' ? null : 'export'))}
              title={t('actions.export', 'EXPORT')}
              type="button"
              >
                <IconDownload size={14} />
                <span className="cn-compose-toolbar__btn-text">{t('actions.export', 'EXPORT')}</span>
              </button>
            {openMenu === 'export' && (
              <div className="cn-compose-toolbar__menu cn-compose-toolbar__menu--right">
              <button
                className="cn-compose-toolbar__menu-item"
                onClick={() => {
                  downloadString(
                    blocksToMarkdown(blocks, activeDocument?.title),
                    `${activeDocument?.title || 'document'}.md`,
                    'text/markdown',
                  );
                  setOpenMenu(null);
                }}
                type="button"
              >
                {t('compose.export_markdown')}
              </button>
              <button
                className="cn-compose-toolbar__menu-item"
                onClick={() => {
                  downloadString(
                    blocksToPlainText(blocks, activeDocument?.title),
                    `${activeDocument?.title || 'document'}.txt`,
                    'text/plain',
                  );
                  setOpenMenu(null);
                }}
                type="button"
              >
                {t('compose.export_plain_text')}
              </button>
              <button
                className="cn-compose-toolbar__menu-item"
                onClick={() => {
                  downloadString(
                    blocksToHtml(blocks, activeDocument?.title),
                    `${activeDocument?.title || 'document'}.html`,
                    'text/html',
                  );
                  setOpenMenu(null);
                }}
                type="button"
              >
                {t('compose.export_html')}
              </button>
              <div className="cn-compose-toolbar__menu-divider" />
              <button
                className="cn-compose-toolbar__menu-item"
                onClick={async () => {
                  await copyRichText(blocks, activeDocument?.title);
                  setOpenMenu(null);
                }}
                type="button"
              >
                {t('compose.copy_all_rich')}
              </button>
              {isPresentationDocument && (
                <>
                  <div className="cn-compose-toolbar__menu-divider" />
                  <button
                    className="cn-compose-toolbar__menu-item"
                    onClick={() => {
                      downloadString(
                        presentationSlidesToMarkdownHandout(
                          blocks,
                          activeDocument?.title,
                          presentationExportLabels,
                        ),
                        `${activeDocument?.title || 'presentation'}-handout.md`,
                        'text/markdown',
                      );
                      setOpenMenu(null);
                    }}
                    type="button"
                  >
                    {t('compose.export_handout_markdown')}
                  </button>
                  <button
                    className="cn-compose-toolbar__menu-item"
                    onClick={() => {
                      downloadString(
                        presentationSlidesToHtmlHandout(
                          blocks,
                          activeDocument?.title,
                          presentationExportLabels,
                          { themeId: activePresentationTheme },
                        ),
                        `${activeDocument?.title || 'presentation'}-handout.html`,
                        'text/html',
                      );
                      setOpenMenu(null);
                    }}
                    type="button"
                  >
                    {t('compose.export_handout_html')}
                  </button>
                  <button
                    className="cn-compose-toolbar__menu-item"
                    onClick={() => {
                      downloadString(
                        presentationSlidesToPlainTextNotes(
                          blocks,
                          activeDocument?.title,
                          presentationExportLabels,
                        ),
                        `${activeDocument?.title || 'presentation'}-presenter-notes.txt`,
                        'text/plain',
                      );
                      setOpenMenu(null);
                    }}
                    type="button"
                  >
                    {t('compose.export_presenter_notes')}
                  </button>
                  <button
                    className="cn-compose-toolbar__menu-item"
                    onClick={async () => {
                      await printHtmlDocument(
                        presentationSlidesToHtmlHandout(
                          blocks,
                          activeDocument?.title,
                          presentationExportLabels,
                          { themeId: activePresentationTheme },
                        ),
                      );
                      setOpenMenu(null);
                    }}
                    type="button"
                  >
                    {t('compose.export_print_pdf')}
                  </button>
                </>
              )}
              <div className="cn-compose-toolbar__menu-divider" />
              <button
                className="cn-compose-toolbar__menu-item"
                onClick={async () => {
                  await exportPowerPoint();
                  setOpenMenu(null);
                }}
                type="button"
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
            type="button"
            >
              <IconPanelRight size={14} />
              <span className="cn-compose-toolbar__btn-text">{t('compose.preview')}</span>
            </button>
        </div>
      </div>

      {showAddBlock && <AddBlockPopup onClose={() => setShowAddBlock(false)} />}
    </>
  );
}
