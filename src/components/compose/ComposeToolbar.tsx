// ComposeToolbar.tsx — Contextual toolbar for Compose canvas
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Plus, Camera, ArrowLeft, ZoomIn, ZoomOut, Maximize2,
  Grid3x3, LayoutList, LayoutDashboard, PanelRight, Link2,
  LayoutGrid, Download, Sparkles, ClipboardCopy, Clock,
} from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { useComposeStore } from '../../store/composeStore';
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

  // ── Export as Markdown ──────────────────────
  const handleExport = useCallback(() => {
    if (blocks.length === 0) return;
    const sorted = [...blocks].sort((a, b) => {
      const rowA = Math.round(a.y / 50);
      const rowB = Math.round(b.y / 50);
      if (rowA !== rowB) return rowA - rowB;
      return a.x - b.x;
    });
    const lines: string[] = [];
    if (activeDocument) lines.push(`# ${activeDocument.title}`, '', '');
    for (const b of sorted) {
      switch (b.block_type) {
        case 'heading': lines.push(`## ${b.content || ''}`, ''); break;
        case 'code': lines.push('```', b.content || '', '```', ''); break;
        case 'separator': lines.push('---', ''); break;
        case 'link': lines.push(`[${b.content}](${b.content})`, ''); break;
        case 'image': lines.push(`![image](${b.content || ''})`, ''); break;
        case 'callout': lines.push(`> **Note:** ${b.content || ''}`, ''); break;
        case 'table': lines.push(b.content || '', ''); break;
        default: lines.push(b.content || '', ''); break;
      }
    }
    const md = lines.join('\n');
    const blob = new Blob([md], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeDocument?.title || 'document'}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }, [blocks, activeDocument]);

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
          <ArrowLeft size={14} />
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
          <Plus size={14} />
          <span>{t('compose.add_block')}</span>
        </button>

        {/* Snap */}
        <button
          className={`cn-compose-toolbar__btn${snapToGrid ? ' cn-compose-toolbar__btn--active' : ''}`}
          onClick={toggleSnapToGrid}
          title={t('compose.snap_grid')}
        >
          <Grid3x3 size={14} />
        </button>

        {/* Connect mode */}
        <button
          className={`cn-compose-toolbar__btn${connectMode ? ' cn-compose-toolbar__btn--active' : ''}`}
          onClick={toggleConnectMode}
          title="Connect blocks"
        >
          <Link2 size={14} />
          {connectMode && <span>CONNECT</span>}
        </button>

        {/* Snapshot save */}
        <button
          className="cn-compose-toolbar__btn"
          onClick={handleSnapshot}
          title={t('compose.snapshot')}
        >
          <Camera size={14} />
        </button>

        {/* Snapshot list / Version History */}
        <button
          className="cn-compose-toolbar__btn"
          onClick={() => setShowSnapshots(true)}
          title="Version History"
        >
          <Clock size={14} />
        </button>

        {showSnapshots && <VersionHistory onClose={() => setShowSnapshots(false)} />}

        <div className="cn-compose-toolbar__spacer" />

        {/* Auto-layout */}
        <button
          className="cn-compose-toolbar__btn"
          onClick={handleAutoLayout}
          title="Auto-layout"
        >
          <LayoutGrid size={14} />
        </button>

        {/* Export */}
        <button
          className="cn-compose-toolbar__btn"
          onClick={handleExport}
          title="Export .md"
        >
          <Download size={14} />
        </button>

        {/* Rich Text Copy */}
        <button
          className="cn-compose-toolbar__btn"
          onClick={() => {
            const sorted = [...blocks].sort((a, b) => a.y - b.y || a.x - b.x);
            const html = sorted.map((b) => {
              const c = (b.content || '').replace(/</g, '&lt;');
              switch (b.block_type) {
                case 'heading': return `<h2>${c}</h2>`;
                case 'code': return `<pre><code>${c}</code></pre>`;
                case 'callout': return `<blockquote><strong>[NOTE]</strong> ${c}</blockquote>`;
                case 'link': return `<p><a href="${b.content || ''}">${b.content || ''}</a></p>`;
                case 'separator': return '<hr/>';
                default: return `<p>${c.replace(/\n/g, '<br/>')}</p>`;
              }
            }).join('\n');
            const blob = new Blob([html], { type: 'text/html' });
            const textBlob = new Blob([sorted.map((b) => b.content || '').join('\n\n')], { type: 'text/plain' });
            navigator.clipboard.write([new ClipboardItem({ 'text/html': blob, 'text/plain': textBlob })]);
          }}
          title="Rich Text Copy"
        >
          <ClipboardCopy size={14} />
        </button>

        {/* Export .pptx */}
        <button
          className="cn-compose-toolbar__btn"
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
          }}
          title="Export .pptx"
        >
          <LayoutDashboard size={14} />
        </button>

        {/* AI Suggest Connections */}
        <button
          className={`cn-compose-toolbar__btn${aiSuggestLoading ? ' cn-compose-toolbar__btn--active' : ''}`}
          onClick={handleAiSuggest}
          disabled={aiSuggestLoading || blocks.length < 2}
          title="AI Suggest Connections"
        >
          <Sparkles size={14} />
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
            <ZoomOut size={13} />
          </button>
          <span className="cn-compose-toolbar__zoom-value">{zoomDisplay}%</span>
          <button
            className="cn-compose-toolbar__zoom-btn"
            onClick={() => setZoom(zoom + 0.1)}
            title={t('compose.zoom_in')}
          >
            <ZoomIn size={13} />
          </button>
          <button
            className="cn-compose-toolbar__zoom-btn"
            onClick={() => setZoom(1)}
            title={t('compose.zoom_fit')}
          >
            <Maximize2 size={13} />
          </button>
        </div>

        <div className="cn-compose-toolbar__divider" />

        {/* View toggle */}
        <button
          className={`cn-compose-toolbar__btn${viewMode === 'canvas' ? ' cn-compose-toolbar__btn--active' : ''}`}
          onClick={() => setViewMode('canvas')}
          title={t('compose.view_canvas')}
        >
          <LayoutDashboard size={14} />
        </button>
        <button
          className={`cn-compose-toolbar__btn${viewMode === 'list' ? ' cn-compose-toolbar__btn--active' : ''}`}
          onClick={() => setViewMode('list')}
          title={t('compose.view_list')}
        >
          <LayoutList size={14} />
        </button>

        <div className="cn-compose-toolbar__divider" />

        {/* Preview toggle */}
        <button
          className={`cn-compose-toolbar__btn${showPreview ? ' cn-compose-toolbar__btn--active' : ''}`}
          onClick={onTogglePreview}
          title="Preview"
        >
          <PanelRight size={14} />
        </button>
      </div>

      {showAddBlock && <AddBlockPopup onClose={() => setShowAddBlock(false)} />}
    </>
  );
}
