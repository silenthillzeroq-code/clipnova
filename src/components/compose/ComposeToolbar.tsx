// ComposeToolbar.tsx — Contextual toolbar for Compose canvas
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  IconPlus, IconCamera, IconArrowLeft, IconZoomIn, IconZoomOut, IconMaximize2,
  IconGrid3x3, IconLayoutList, IconLayoutDashboard, IconPanelRight, IconLink,
  IconLayoutGrid, IconDownload, IconSparkles, IconClock, IconListTree,
} from '../common/BrutalIcons';
import { invoke } from '@tauri-apps/api/core';
import { useComposeStore } from '../../store/composeStore';
import { blocksToMarkdown, blocksToPlainText, blocksToHtml, downloadString, copyRichText } from '../../lib/composeExport';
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
  const connections = useComposeStore((s) => s.connections);
  const viewMode = useComposeStore((s) => s.viewMode);
  const zoom = useComposeStore((s) => s.zoom);
  const snapToGrid = useComposeStore((s) => s.snapToGrid);
  const deselectDocument = useComposeStore((s) => s.deselectDocument);
  const renameDocument = useComposeStore((s) => s.renameDocument);
  const setViewMode = useComposeStore((s) => s.setViewMode);
  const setZoom = useComposeStore((s) => s.setZoom);
  const toggleSnapToGrid = useComposeStore((s) => s.toggleSnapToGrid);
  const createSnapshot = useComposeStore((s) => s.createSnapshot);
  const connectMode = useComposeStore((s) => s.connectMode);
  const toggleConnectMode = useComposeStore((s) => s.toggleConnectMode);
  const updateBlock = useComposeStore((s) => s.updateBlock);

  const [showAddBlock, setShowAddBlock] = useState(false);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [showSnapshots, setShowSnapshots] = useState(false);
  const [showExport, setShowExport] = useState(false);

  const handleBack = useCallback(() => {
    deselectDocument();
  }, [deselectDocument]);

  const handleStartRename = useCallback(() => {
    if (!activeDocument) return;
    setTitleDraft(activeDocument.title);
    setIsEditingTitle(true);
  }, [activeDocument]);

  const handleFinishRename = useCallback(() => {
    if (!activeDocument || !titleDraft.trim()) {
      setIsEditingTitle(false);
      return;
    }
    renameDocument(activeDocument.id, titleDraft.trim());
    setIsEditingTitle(false);
  }, [activeDocument, titleDraft, renameDocument]);

  const handleTitleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter') handleFinishRename();
      if (e.key === 'Escape') setIsEditingTitle(false);
    },
    [handleFinishRename],
  );

  const handleSnapshot = useCallback(() => {
    if (!activeDocument) return;
    const name = `Snapshot ${new Date().toLocaleString()}`;
    createSnapshot(name);
  }, [activeDocument, createSnapshot]);

  // ── Auto-layout ─────────────────────────────
  const handleAutoLayout = useCallback(() => {
    if (blocks.length === 0) return;
    const COLS = 3;
    const GAP_X = 260;
    const GAP_Y = 160;
    const sorted = [...blocks].sort((a, b) => {
      const rowA = Math.round(a.y / 100);
      const rowB = Math.round(b.y / 100);
      if (rowA !== rowB) return rowA - rowB;
      return a.x - b.x;
    });
    sorted.forEach((block, i) => {
      const col = i % COLS;
      const row = Math.floor(i / COLS);
      updateBlock({ ...block, x: col * GAP_X + 40, y: row * GAP_Y + 40 });
    });
  }, [blocks, updateBlock]);

  // ── AI Suggest Connections ─────────────────
  const [aiSuggestLoading, setAiSuggestLoading] = useState(false);
  const handleAiSuggest = useCallback(async () => {
    if (blocks.length < 2 || !activeDocument) return;
    setAiSuggestLoading(true);
    try {
      const blocksJson = JSON.stringify(
        blocks.map((b) => ({ id: b.id, type: b.block_type, content: b.content?.slice(0, 200) })),
      );
      const result = await invoke<string>('compose_ai_suggest_connections', { blocksJson });
      console.log('[ComposeToolbar] AI suggested connections:', result);
      // Result is typically a JSON string of suggestions — could be parsed and applied
    } catch (e) {
      console.error('[ComposeToolbar] AI suggest failed:', e);
    }
    setAiSuggestLoading(false);
  }, [blocks, activeDocument]);

  const zoomDisplay = Math.round(zoom * 100);

  return (
    <>
      <div className="cn-compose-toolbar">
        {/* Back + Breadcrumb */}
        <button
          className="cn-compose-toolbar__btn"
          onClick={handleBack}
          title={t('compose.back_to_list')}
        >
          <IconArrowLeft size={14} />
        </button>

        <div className="cn-compose-toolbar__breadcrumb">
          <span className="cn-compose-toolbar__breadcrumb-root">{t('compose.title')}</span>
          <span className="cn-compose-toolbar__breadcrumb-sep">›</span>
          {isEditingTitle ? (
            <input
              className="cn-compose-toolbar__title-input"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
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

        {/* + Block */}
        <button
          className="cn-compose-toolbar__btn cn-compose-toolbar__btn--accent"
          onClick={() => setShowAddBlock(true)}
          title={t('compose.add_block')}
        >
          <IconPlus size={14} />
          <span>{t('compose.add_block')}</span>
        </button>

        {/* Snap */}
        <button
          className={`cn-compose-toolbar__btn${snapToGrid ? ' cn-compose-toolbar__btn--active' : ''}`}
          onClick={toggleSnapToGrid}
          title={t('compose.snap_grid')}
        >
          <IconGrid3x3 size={14} />
        </button>

        {/* Connect mode */}
        <button
          className={`cn-compose-toolbar__btn${connectMode ? ' cn-compose-toolbar__btn--active' : ''}`}
          onClick={toggleConnectMode}
          title={t('tooltips.connect_blocks')}
        >
          <IconLink size={14} />
          {connectMode && <span>{t('actions.connect_action')}</span>}
        </button>

        {/* Snapshot save */}
        <button
          className="cn-compose-toolbar__btn"
          onClick={handleSnapshot}
          title={t('compose.snapshot')}
        >
          <IconCamera size={14} />
        </button>

        {/* Snapshot list / Version History */}
        <button
          className="cn-compose-toolbar__btn"
          onClick={() => setShowSnapshots(true)}
          title={t('tooltips.version_history')}
        >
          <IconClock size={14} />
        </button>

        {showSnapshots && <VersionHistory onClose={() => setShowSnapshots(false)} />}

        <div className="cn-compose-toolbar__spacer" />

        {/* Auto-TOC */}
        <button
          className="cn-compose-toolbar__btn"
          onClick={() => {
            if (!activeDocument) return;
            const sorted = [...blocks].sort((a, b) => a.y - b.y || a.x - b.x);
            const headings = sorted.filter(b => b.block_type === 'heading');
            if (headings.length === 0) return;
            
            const tocLines = headings.map(h => {
              const text = (h.content || '').replace(/^#{1,6}\s+/, '').trim();
              const level = (h.content || '').match(/^#{1,6}/)?.[0].length || 1;
              const indent = '  '.repeat(level - 1);
              return `${indent}- [${text}]()`;
            });
            
            useComposeStore.getState().addBlock(
              activeDocument.id,
              'text',
              `**Table of Contents**\n\n${tocLines.join('\n')}`,
              Math.min(...blocks.map(b => b.x)) - 300,
              Math.min(...blocks.map(b => b.y))
            );
          }}
          title={t('tooltips.generate_toc')}
        >
          <IconListTree size={14} />
        </button>

        {/* Auto-layout */}
        <button
          className="cn-compose-toolbar__btn"
          onClick={handleAutoLayout}
          title={t('tooltips.auto_layout')}
        >
          <IconLayoutGrid size={14} />
        </button>

        {/* Export dropdown */}
        <div className="cn-compose-toolbar__dropdown-wrapper" style={{ position: 'relative' }}>
          <button
            className={`cn-compose-toolbar__btn${showExport ? ' cn-compose-toolbar__btn--active' : ''}`}
            onClick={() => setShowExport(!showExport)}
            title={t('tooltips.export_md')}
          >
            <IconDownload size={14} />
            <span>{t("actions.export", "EXPORT")}</span>
          </button>
          {showExport && (
            <div className="cn-compose-toolbar__export-menu">
              <button
                className="cn-compose-toolbar__export-item"
                onClick={() => {
                  const md = blocksToMarkdown(blocks, activeDocument?.title);
                  downloadString(md, `${activeDocument?.title || 'document'}.md`, 'text/markdown');
                  setShowExport(false);
                }}
              >
                📝 MARKDOWN (.md)
              </button>
              <button
                className="cn-compose-toolbar__export-item"
                onClick={() => {
                  const txt = blocksToPlainText(blocks, activeDocument?.title);
                  downloadString(txt, `${activeDocument?.title || 'document'}.txt`, 'text/plain');
                  setShowExport(false);
                }}
              >
                📄 PLAIN TEXT (.txt)
              </button>
              <button
                className="cn-compose-toolbar__export-item"
                onClick={() => {
                  const html = blocksToHtml(blocks, activeDocument?.title);
                  downloadString(html, `${activeDocument?.title || 'document'}.html`, 'text/html');
                  setShowExport(false);
                }}
              >
                🌐 HTML (.html)
              </button>
              <div className="cn-compose-toolbar__export-divider" />
              <button
                className="cn-compose-toolbar__export-item"
                onClick={async () => {
                  await copyRichText(blocks, activeDocument?.title);
                  setShowExport(false);
                }}
              >
                📋 COPY ALL (Rich)
              </button>
              <div className="cn-compose-toolbar__export-divider" />
              <button
                className="cn-compose-toolbar__export-item"
                onClick={async () => {
                  const PptxGenJS = (await import('pptxgenjs')).default;
                  const pptx = new PptxGenJS();
                  pptx.layout = 'LAYOUT_WIDE';
                  const sorted = [...blocks].sort((a, b) => a.y - b.y || a.x - b.x);
                  if (sorted.length === 0) return;
                  for (const b of sorted) {
                    if (b.block_type === 'separator') continue;
                    const slide = pptx.addSlide();
                    if (b.block_type === 'heading') {
                      slide.addText(b.content || '', { x: 0.5, y: 0.5, fontSize: 28, bold: true, color: '333333' });
                    } else if (b.block_type === 'code') {
                      slide.addText(b.content || '', { x: 0.5, y: 0.5, w: '90%', h: '80%', fontSize: 12, fontFace: 'Courier New', color: '444444' });
                    } else {
                      slide.addText(b.content || '', { x: 0.5, y: 0.5, w: '90%', h: '80%', fontSize: 16, color: '333333' });
                    }
                  }
                  const filename = (activeDocument?.title || 'compose') + '.pptx';
                  pptx.writeFile({ fileName: filename });
                  setShowExport(false);
                }}
              >
                📊 POWERPOINT (.pptx)
              </button>
            </div>
          )}
        </div>

        {/* AI Suggest Connections */}
        <button
          className={`cn-compose-toolbar__btn${aiSuggestLoading ? ' cn-compose-toolbar__btn--active' : ''}`}
          onClick={handleAiSuggest}
          disabled={aiSuggestLoading || blocks.length < 2}
          title={t('tooltips.ai_suggest_connections')}
        >
          <IconSparkles size={14} />
        </button>

        {/* Info */}
        <span className="cn-compose-toolbar__info">
          {blocks.length}B · {connections.length}C
        </span>

        <div className="cn-compose-toolbar__divider" />

        {/* Zoom */}
        <div className="cn-compose-toolbar__zoom">
          <button
            className="cn-compose-toolbar__zoom-btn"
            onClick={() => setZoom(zoom - 0.1)}
            title={t('compose.zoom_out')}
          >
            <IconZoomOut size={13} />
          </button>
          <span className="cn-compose-toolbar__zoom-value">{zoomDisplay}%</span>
          <button
            className="cn-compose-toolbar__zoom-btn"
            onClick={() => setZoom(zoom + 0.1)}
            title={t('compose.zoom_in')}
          >
            <IconZoomIn size={13} />
          </button>
          <button
            className="cn-compose-toolbar__zoom-btn"
            onClick={() => setZoom(1)}
            title={t('compose.zoom_fit')}
          >
            <IconMaximize2 size={13} />
          </button>
        </div>

        <div className="cn-compose-toolbar__divider" />

        {/* View toggle */}
        <button
          className={`cn-compose-toolbar__btn${viewMode === 'canvas' ? ' cn-compose-toolbar__btn--active' : ''}`}
          onClick={() => setViewMode('canvas')}
          title={t('compose.view_canvas')}
        >
          <IconLayoutDashboard size={14} />
        </button>
        <button
          className={`cn-compose-toolbar__btn${viewMode === 'list' ? ' cn-compose-toolbar__btn--active' : ''}`}
          onClick={() => setViewMode('list')}
          title={t('compose.view_list')}
        >
          <IconLayoutList size={14} />
        </button>

        <div className="cn-compose-toolbar__divider" />

        {/* Preview toggle */}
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
