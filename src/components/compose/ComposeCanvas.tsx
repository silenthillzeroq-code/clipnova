// ComposeCanvas.tsx — Canvas with pan, zoom, grid, and block rendering
import { useCallback, useRef, useEffect, useState, Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import { IconLayers } from '../common/BrutalIcons';
import { ComposeBlock } from './ComposeBlock';
import { ConnectionPopup } from './ConnectionPopup';
import { Minimap } from './Minimap';
import { BlockSearch } from './BlockSearch';
import { useComposeStore } from '../../store/composeStore';
import { useDragClipStore } from '../../store/dragClipStore';
import type { ComposeConnection } from '../../lib/types';

import './ComposeCanvas.css';

export function ComposeCanvas() {
  const { t } = useTranslation();

  const activeDocument = useComposeStore((s) => s.activeDocument);
  const blocks = useComposeStore((s) => s.blocks);
  const connections = useComposeStore((s) => s.connections);
  const viewMode = useComposeStore((s) => s.viewMode);
  const zoom = useComposeStore((s) => s.zoom);
  const panOffset = useComposeStore((s) => s.panOffset);
  const addBlock = useComposeStore((s) => s.addBlock);
  const selectBlock = useComposeStore((s) => s.selectBlock);
  const selectedBlockId = useComposeStore((s) => s.selectedBlockId);
  const deleteBlock = useComposeStore((s) => s.deleteBlock);
  const setZoom = useComposeStore((s) => s.setZoom);
  const setPanOffset = useComposeStore((s) => s.setPanOffset);
  const connectMode = useComposeStore((s) => s.connectMode);
  const toggleConnectMode = useComposeStore((s) => s.toggleConnectMode);

  const [connPopup, setConnPopup] = useState<{ conn: ComposeConnection; x: number; y: number } | null>(null);
  const [focusedBlockId, setFocusedBlockId] = useState<string | null>(null);
  const [showSearch, setShowSearch] = useState(false);
  const [showSearchReplace, setShowSearchReplace] = useState(false);
  const [zenMode, setZenMode] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const isPanning = useRef(false);
  const panStart = useRef({ x: 0, y: 0, ox: 0, oy: 0 });

  // ── Pan handling ────────────────────────────
  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      // Pan on middle mouse button always, or LMB on empty canvas area
      const target = e.target as HTMLElement;
      const isCanvasBg = target.classList.contains('cn-compose-canvas') ||
        target.classList.contains('cn-compose-canvas__world');
      if (e.button === 1 || (e.button === 0 && isCanvasBg)) {
        e.preventDefault();
        isPanning.current = true;
        panStart.current = {
          x: e.clientX,
          y: e.clientY,
          ox: panOffset.x,
          oy: panOffset.y,
        };
      }
    },
    [panOffset],
  );

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isPanning.current) return;
      const dx = e.clientX - panStart.current.x;
      const dy = e.clientY - panStart.current.y;
      setPanOffset({
        x: panStart.current.ox + dx,
        y: panStart.current.oy + dy,
      });
    };

    const handleMouseUp = () => {
      isPanning.current = false;
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [setPanOffset]);

  // ── Zoom handling (Ctrl+wheel) ─ native to avoid passive ──
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const zoomRef = { current: zoom };
    zoomRef.current = zoom;

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        e.stopPropagation();
        const delta = e.deltaY > 0 ? -0.05 : 0.05;
        setZoom(zoomRef.current + delta);
      }
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoom, setZoom]);

  // ── Canvas click: deselect ──────────────────
  const handleCanvasClick = useCallback(
    (e: React.MouseEvent) => {
      if (e.target === e.currentTarget || (e.target as HTMLElement).classList.contains('cn-compose-canvas__world')) {
        selectBlock(null);
        setFocusedBlockId(null);
      }
    },
    [selectBlock],
  );

  // ── Double-click: add text block ────────────
  const handleDoubleClick = useCallback(
    (e: React.MouseEvent) => {
      if (!activeDocument) return;
      const target = e.target as HTMLElement;
      if (!target.classList.contains('cn-compose-canvas__world')) return;

      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;

      const x = (e.clientX - rect.left - panOffset.x) / zoom;
      const y = (e.clientY - rect.top - panOffset.y) / zoom;

      addBlock(activeDocument.id, 'text', '', Math.round(x), Math.round(y));
    },
    [activeDocument, addBlock, panOffset, zoom],
  );

  // ── Custom drag drop handler (Tauri blocks HTML5 DnD) ──
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const onMouseUp = (e: MouseEvent) => {
      const store = useDragClipStore.getState();
      if (!store.isDragging) return;
      if (!activeDocument) {
        store.cancelDrag();
        return;
      }

      const clips = store.endDrag();
      if (clips.length === 0) return;

      const rect = el.getBoundingClientRect();
      // Check if mouse is within canvas bounds
      if (
        e.clientX < rect.left || e.clientX > rect.right ||
        e.clientY < rect.top || e.clientY > rect.bottom
      ) {
        return; // Dropped outside canvas
      }

      const { panOffset: po, zoom: z, blocks: currentBlocks, pinClipToBlock } = useComposeStore.getState();
      let x = (e.clientX - rect.left - po.x) / z;
      let y = (e.clientY - rect.top - po.y) / z;

      // Alt+drag → pin to existing block under cursor
      if (e.altKey) {
        const targetBlock = currentBlocks.find((b) =>
          x >= b.x && x <= b.x + b.width &&
          y >= b.y && y <= b.y + b.height
        );
        if (targetBlock) {
          for (const clip of clips) {
            pinClipToBlock(targetBlock.id, clip.id);
          }
          return;
        }
      }

      for (const clip of clips) {
        addBlock(
          activeDocument.id,
          clip.content_type ?? 'text',
          clip.content ?? '',
          Math.round(x),
          Math.round(y),
          clip.id,
        );
        x += 240;
        if (x > 800) {
          x = 60;
          y += 150;
        }
      }
    };

    window.addEventListener('mouseup', onMouseUp);
    return () => window.removeEventListener('mouseup', onMouseUp);
  }, [activeDocument, addBlock]);

  // ── OS file drag-drop (Tauri event) ──────────
  useEffect(() => {
    if (!activeDocument) return;
    let unlisten: (() => void) | null = null;

    import('@tauri-apps/api/event').then(({ listen }) => {
      listen<{ paths: string[] }>('tauri://drag-drop', (event) => {
        const paths = event.payload?.paths;
        if (!paths || paths.length === 0 || !activeDocument) return;

        const { panOffset: po, zoom: z } = useComposeStore.getState();
        let x = (-po.x + 100) / z;
        let y = (-po.y + 100) / z;

        for (const filePath of paths) {
          const isImage = /\.(png|jpe?g|gif|bmp|webp|svg)$/i.test(filePath);
          addBlock(
            activeDocument.id,
            isImage ? 'image' : 'file',
            filePath,
            Math.round(x),
            Math.round(y),
          );
          x += 240;
          if (x > 800) { x = 60; y += 150; }
        }
      }).then((fn) => { unlisten = fn; });
    });

    return () => { if (unlisten) unlisten(); };
  }, [activeDocument, addBlock]);

  // ── Connection click → popup ────────────────
  const handleConnectionClick = useCallback(
    (conn: ComposeConnection, e: React.MouseEvent) => {
      e.stopPropagation();
      setConnPopup({ conn, x: e.clientX, y: e.clientY });
    },
    [],
  );

  // ── Keyboard shortcuts ──────────────────────
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // Don't fire shortcuts when editing text
      const tag = (e.target as HTMLElement).tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement).isContentEditable) return;

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedBlockId) {
          deleteBlock(selectedBlockId);
        }
      }
      if (e.key === 'Escape') {
        selectBlock(null);
        setFocusedBlockId(null);
        setConnPopup(null);
        if (connectMode) toggleConnectMode();
      }
      // Ctrl+D: duplicate selected block
      if ((e.ctrlKey || e.metaKey) && e.key === 'd') {
        e.preventDefault();
        if (selectedBlockId && activeDocument) {
          const src = blocks.find((b) => b.id === selectedBlockId);
          if (src) {
            addBlock(
              activeDocument.id,
              src.block_type,
              src.content,
              src.x + 40,
              src.y + 40,
              src.source_clip_id ?? undefined,
            );
          }
        }
      }
      // Ctrl+F: search blocks
      if ((e.ctrlKey || e.metaKey) && e.key === 'f') {
        e.preventDefault();
        setShowSearch(true);
        setShowSearchReplace(false);
      }
      // Ctrl+H: find & replace
      if ((e.ctrlKey || e.metaKey) && e.key === 'h') {
        e.preventDefault();
        setShowSearch(true);
        setShowSearchReplace(true);
      }
      // F11: Focus Mode (fullscreen canvas)
      if (e.key === 'F11') {
        e.preventDefault();
        if (document.fullscreenElement) {
          document.exitFullscreen();
        } else {
          containerRef.current?.requestFullscreen();
        }
      }
      // Tab / Shift+Tab: navigate between blocks
      if (e.key === 'Tab') {
        e.preventDefault();
        if (blocks.length === 0) return;
        const sorted = [...blocks].sort((a, b) => a.sort_order - b.sort_order);
        const currentIdx = sorted.findIndex((b) => b.id === selectedBlockId);
        if (e.shiftKey) {
          const prevIdx = currentIdx > 0 ? currentIdx - 1 : sorted.length - 1;
          selectBlock(sorted[prevIdx].id);
        } else {
          const nextIdx = currentIdx < sorted.length - 1 ? currentIdx + 1 : 0;
          selectBlock(sorted[nextIdx].id);
        }
      }
      // Ctrl+Arrow: move selected block by grid step
      if ((e.ctrlKey || e.metaKey) && e.key.startsWith('Arrow') && selectedBlockId) {
        e.preventDefault();
        const block = blocks.find((b) => b.id === selectedBlockId);
        if (!block) return;
        const step = 24; // grid size
        const dx = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0;
        const dy = e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0;
        useComposeStore.getState().updateBlockPosition(block.id, block.x + dx, block.y + dy);
      }
      // Ctrl+Z: Undo (without Shift — Shift+Z is Zen Mode)
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key === 'z') {
        e.preventDefault();
        useComposeStore.getState().undo();
      }
      // Ctrl+Y: Redo
      if ((e.ctrlKey || e.metaKey) && e.key === 'y') {
        e.preventDefault();
        useComposeStore.getState().redo();
      }
      // Ctrl+Shift+Z: Zen Mode (hide chrome)
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'Z') {
        e.preventDefault();
        setZenMode((prev) => !prev);
      }
      // Zoom: Ctrl+(=/+/-) and Ctrl+0
      if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+' || e.key === '-')) {
        e.preventDefault();
        const { zoom, setZoom } = useComposeStore.getState();
        if (e.key === '=' || e.key === '+') setZoom(Math.min(zoom + 0.1, 2));
        if (e.key === '-') setZoom(Math.max(zoom - 0.1, 0.1));
      }
      if ((e.ctrlKey || e.metaKey) && e.key === '0') {
        e.preventDefault();
        useComposeStore.getState().setZoom(1);
        useComposeStore.getState().setPanOffset({ x: 0, y: 0 });
      }
      // Fit-to-screen: Ctrl+Shift+F
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'F') {
        e.preventDefault();
        if (blocks.length > 0) {
           const minX = Math.min(...blocks.map(b => b.x));
           const maxX = Math.max(...blocks.map(b => b.x + (b.width || 220)));
           const minY = Math.min(...blocks.map(b => b.y));
           const maxY = Math.max(...blocks.map(b => b.y + (b.height || 120)));
           const padding = 100;
           const w = (maxX - minX) + padding * 2;
           const h = (maxY - minY) + padding * 2;
           const containerW = window.innerWidth - 300;
           const containerH = window.innerHeight - 100;
           const zoomW = containerW / w;
           const zoomH = containerH / h;
           const newZoom = Math.max(0.1, Math.min(1, zoomW, zoomH));
           useComposeStore.getState().setZoom(newZoom);
           useComposeStore.getState().setPanOffset({ x: -(minX - padding) * newZoom, y: -(minY - padding) * newZoom });
        }
      }
      // Ungroup: Ctrl+Shift+G
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'G') {
        e.preventDefault();
        if (selectedBlockId) {
           const block = blocks.find(b => b.id === selectedBlockId);
           if (block && block.group_id) {
             useComposeStore.getState().ungroupBlocks(block.group_id);
           }
        }
      }
      // Group: Ctrl+G (without Shift)
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key === 'g') {
        e.preventDefault();
        if (selectedBlockId) {
          const groupId = crypto.randomUUID();
          // Group the selected block (in future: multi-select support)
          useComposeStore.getState().groupBlocks([selectedBlockId], groupId);
        }
      }
      // Toggle Canvas/List view: Ctrl+L
      if ((e.ctrlKey || e.metaKey) && e.key === 'l') {
        e.preventDefault();
        const { viewMode, setViewMode } = useComposeStore.getState();
        setViewMode(viewMode === 'canvas' ? 'list' : 'canvas');
      }
      // Enter on selected block → expand (open editor)
      if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey && selectedBlockId) {
        // Only trigger if no input/textarea is focused
        const active = document.activeElement;
        const isInput = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || (active as HTMLElement).isContentEditable);
        if (!isInput) {
          e.preventDefault();
          useComposeStore.getState().setExpandBlockId(selectedBlockId);
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [selectedBlockId, deleteBlock, selectBlock, connectMode, toggleConnectMode, activeDocument, blocks, addBlock]);

  // ── Auto-snapshots every 5 minutes ──────────
  useEffect(() => {
    if (!activeDocument || blocks.length === 0) return;
    const interval = setInterval(() => {
      const store = useComposeStore.getState();
      if (store.activeDocument && store.blocks.length > 0) {
        store.createSnapshot(`Auto-save ${new Date().toLocaleTimeString()}`);
      }
    }, 5 * 60 * 1000); // 5 minutes
    return () => clearInterval(interval);
  }, [activeDocument, blocks.length]);

  // ── Get block center for SVG ────────────────
  const getBlockCenter = useCallback(
    (blockId: string): { x: number; y: number } | null => {
      const block = blocks.find((b) => b.id === blockId);
      if (!block) return null;
      return {
        x: block.x + (block.width || 220) / 2,
        y: block.y + (block.height || 120) / 2,
      };
    },
    [blocks],
  );

  // ── Bézier path between two points ──────────
  const getBezierPath = (from: { x: number; y: number }, to: { x: number; y: number }): string => {
    const dx = to.x - from.x;
    const cpOffset = Math.min(Math.abs(dx) * 0.5, 100);
    return `M ${from.x} ${from.y} C ${from.x + cpOffset} ${from.y}, ${to.x - cpOffset} ${to.y}, ${to.x} ${to.y}`;
  };

  // ── Canvas bounding box (supports negative coordinates) ──
  const PAD = 400;
  const minX = blocks.length > 0 ? blocks.reduce((m, b) => Math.min(m, b.x), Infinity) : 0;
  const minY = blocks.length > 0 ? blocks.reduce((m, b) => Math.min(m, b.y), Infinity) : 0;
  const maxX = blocks.reduce((m, b) => Math.max(m, b.x + (b.width || 220)), 2000);
  const maxY = blocks.reduce((m, b) => Math.max(m, b.y + (b.height || 120)), 2000);
  const worldLeft = Math.min(minX, 0) - PAD;
  const worldTop = Math.min(minY, 0) - PAD;
  const canvasW = maxX - worldLeft + PAD;
  const canvasH = maxY - worldTop + PAD;

  if (!activeDocument) return null;

  // ── LIST VIEW ───────────────────────────────
  // Row resize proportions: key = rowIdx, value = array of flex percents per cell
  const [rowProportions, setRowProportions] = useState<Record<number, number[]>>({});

  if (viewMode === 'list') {
    // Group blocks with similar Y into rows for side-by-side layout
    const groupBlocksIntoRows = (blockList: typeof blocks) => {
      if (blockList.length === 0) return [];
      const threshold = 50;
      const sorted = [...blockList].sort((a, b) => {
        const rowA = Math.round(a.y / threshold);
        const rowB = Math.round(b.y / threshold);
        if (rowA !== rowB) return rowA - rowB;
        return a.x - b.x;
      });
      const rows: typeof blocks[] = [];
      let currentRow = [sorted[0]];
      let currentRowY = sorted[0].y;
      for (let i = 1; i < sorted.length; i++) {
        const block = sorted[i];
        if (Math.abs(block.y - currentRowY) <= threshold) {
          currentRow.push(block);
        } else {
          rows.push(currentRow);
          currentRow = [block];
          currentRowY = block.y;
        }
      }
      rows.push(currentRow);
      return rows;
    };

    const rows = groupBlocksIntoRows(blocks);

    const handleResizeStart = (rowIdx: number, handleIdx: number, startX: number, totalWidth: number, row: typeof blocks) => {
      const proportions = rowProportions[rowIdx] || row.map(() => 100 / row.length);
      const onMove = (e: MouseEvent) => {
        const dx = e.clientX - startX;
        const pctDelta = (dx / totalWidth) * 100;
        const next = [...proportions];
        const newLeft = proportions[handleIdx] + pctDelta;
        const newRight = proportions[handleIdx + 1] - pctDelta;
        if (newLeft >= 15 && newRight >= 15) {
          next[handleIdx] = newLeft;
          next[handleIdx + 1] = newRight;
          setRowProportions((prev) => ({ ...prev, [rowIdx]: next }));
        }
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
      };
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    };

    return (
      <div className="cn-compose-canvas cn-compose-canvas--list">
        {rows.length === 0 ? (
          <div className="cn-compose-canvas__empty">
            <IconLayers size={32} />
            <span>{t('compose.no_blocks')}</span>
          </div>
        ) : (
          <div className="cn-compose-canvas__list-container">
            {rows.map((row, rowIdx) =>
              row.length === 1 ? (
                <ComposeBlock key={row[0].id} block={row[0]} listMode />
              ) : (
                <div key={`row-${rowIdx}`} className="cn-compose-canvas__list-row">
                  {row.map((block, cellIdx) => {
                    const proportions = rowProportions[rowIdx] || row.map(() => 100 / row.length);
                    const flex = proportions[cellIdx] ?? (100 / row.length);
                    return (
                      <Fragment key={block.id}>
                        <div
                          className="cn-compose-canvas__list-row-cell"
                          style={{ flex: `${flex} 1 0%` }}
                        >
                          <ComposeBlock block={block} listMode />
                        </div>
                        {cellIdx < row.length - 1 && (
                          <div
                            className="cn-compose-canvas__resize-handle"
                            onMouseDown={(e) => {
                              const rowEl = e.currentTarget.parentElement;
                              if (rowEl) handleResizeStart(rowIdx, cellIdx, e.clientX, rowEl.offsetWidth, row);
                            }}
                          />
                        )}
                      </Fragment>
                    );
                  })}
                </div>
              ),
            )}
          </div>
        )}
      </div>
    );
  }

  // ── CANVAS VIEW ─────────────────────────────
  return (
    <div
      ref={containerRef}
      className={`cn-compose-canvas${connectMode ? ' cn-compose-canvas--connect' : ''}`}
      style={{
        '--canvas-pan-x': panOffset.x,
        '--canvas-pan-y': panOffset.y,
        '--canvas-zoom': zoom,
      } as React.CSSProperties}
      onMouseDown={handleMouseDown}
      onClick={handleCanvasClick}
      onDoubleClick={handleDoubleClick}
    >
      <div
        className="cn-compose-canvas__world"
        style={{
          transform: `translate(${panOffset.x}px, ${panOffset.y}px) scale(${zoom})`,
          left: worldLeft,
          top: worldTop,
          width: canvasW,
          height: canvasH,
        }}
      >
        {/* SVG connections — Bézier curves */}
        <svg
          className="cn-compose-canvas__connections"
          style={{ width: canvasW, height: canvasH }}
        >
          {connections.map((conn) => {
            const from = getBlockCenter(conn.from_block_id);
            const to = getBlockCenter(conn.to_block_id);
            if (!from || !to) return null;

            // Color by connection type
            const connType = conn.conn_type || 'flow';
            const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };

            return (
              <g key={conn.id}>
                <path
                  className={`cn-compose-canvas__connection-line cn-compose-canvas__connection-line--${connType}`}
                  d={getBezierPath(from, to)}
                  style={{ pointerEvents: 'stroke' }}
                  onClick={(e) => handleConnectionClick(conn, e as unknown as React.MouseEvent)}
                />
                {conn.label && (
                  <text
                    x={mid.x}
                    y={mid.y - 8}
                    className="cn-compose-canvas__connection-label"
                    textAnchor="middle"
                  >
                    {conn.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        {/* Focus overlay — dims all blocks except focused */}
        {focusedBlockId && (
          <div
            className="cn-compose-canvas__focus-overlay"
            onClick={() => setFocusedBlockId(null)}
          />
        )}

        {/* Ghost blocks — drag preview */}
        {useDragClipStore.getState().isDragging && (() => {
          const store = useDragClipStore.getState();
          if (!store.isDragging || !containerRef.current) return null;
          const rect = containerRef.current.getBoundingClientRect();
          let gx = (store.mouseX - rect.left - panOffset.x) / zoom;
          let gy = (store.mouseY - rect.top - panOffset.y) / zoom;
          return store.draggedClips.map((clip, i) => {
            const x = gx + i * 240;
            const y = gy;
            return (
              <div
                key={`ghost-${i}`}
                className="cn-compose-canvas__ghost-block"
                style={{ left: x > 800 ? 60 + (i % 3) * 240 : x, top: x > 800 ? y + 150 * Math.floor(i / 3) : y, width: 220, height: 100 }}
              >
                <span>{clip.content_type?.toUpperCase() || 'TEXT'}</span>
              </div>
            );
          });
        })()}

        {/* Groups (Underlays) */}
        {(() => {
          const groups = new Map<string, { minX: number; maxX: number; minY: number; maxY: number }>();
          blocks.forEach(b => {
            if (!b.group_id) return;
            const bX = b.x;
            const bY = b.y;
            const bW = b.width || 220;
            const bH = b.height || 120;
            if (!groups.has(b.group_id)) {
              groups.set(b.group_id, { minX: bX, maxX: bX + bW, minY: bY, maxY: bY + bH });
            } else {
              const g = groups.get(b.group_id)!;
              g.minX = Math.min(g.minX, bX);
              g.maxX = Math.max(g.maxX, bX + bW);
              g.minY = Math.min(g.minY, bY);
              g.maxY = Math.max(g.maxY, bY + bH);
            }
          });

          return Array.from(groups.entries()).map(([groupId, rect]) => {
            const pad = 20; // padding around blocks for the group box
            return (
              <div
                key={`group-${groupId}`}
                className="cn-compose-canvas__group"
                style={{
                  left: rect.minX - pad,
                  top: rect.minY - pad,
                  width: rect.maxX - rect.minX + pad * 2,
                  height: rect.maxY - rect.minY + pad * 2,
                }}
              />
            );
          });
        })()}

        {/* Blocks */}
        {blocks.map((block) => (
          <div
            key={block.id}
            className={focusedBlockId && focusedBlockId !== block.id ? 'cn-compose-canvas__block--dimmed' : ''}
            onDoubleClick={(e) => {
              e.stopPropagation();
              setFocusedBlockId(block.id);
              selectBlock(block.id);
            }}
          >
            <ComposeBlock block={block} />
          </div>
        ))}

        {/* Empty hint */}
        {blocks.length === 0 && (
          <div className="cn-compose-canvas__empty">
            <IconLayers size={32} />
            <span>{t('compose.no_blocks')}</span>
          </div>
        )}
      </div>

      {/* Connection popup */}
      {connPopup && (
        <ConnectionPopup
          connection={connPopup.conn}
          x={connPopup.x}
          y={connPopup.y}
          onClose={() => setConnPopup(null)}
        />
      )}

      {/* Minimap — canvas mode only, hidden in zen */}
      {viewMode === 'canvas' && !zenMode && <Minimap />}

      {/* Block search / Find & Replace overlay — hidden in zen */}
      {showSearch && !zenMode && (
        <BlockSearch
          onClose={() => { setShowSearch(false); setShowSearchReplace(false); }}
          replaceMode={showSearchReplace}
        />
      )}

      {/* Zen mode indicator */}
      {zenMode && (
        <div className="cn-compose-canvas__zen-indicator">ZEN · Ctrl+Shift+Z to exit</div>
      )}
    </div>
  );
}
