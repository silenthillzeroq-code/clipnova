// ImageEditor.tsx — Canvas-based image editor
import { useRef, useState, useEffect, useCallback } from 'react';
import { invoke } from '@tauri-apps/api/core';
import {
  IconPencil, IconType, IconCrop, IconSquare, IconMoveRight, IconUndo, IconRedo,
  IconSave, IconEye, IconRotate, IconEraser,
} from '../common/BrutalIcons';
import { useTranslation } from 'react-i18next';
import './ImageEditor.css';

type Tool = 'draw' | 'text' | 'crop' | 'blur' | 'arrow' | 'eraser';

interface ImageEditorProps {
  imageSrc: string;
  clipId: string;
  onOcr?: (provider: 'windows' | 'ai') => void;
  hasAiOcr?: boolean;
  onSaved?: () => void;
}

interface Point { x: number; y: number }

export function ImageEditor({ imageSrc, clipId, onOcr, hasAiOcr, onSaved }: ImageEditorProps) {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const textInputRef = useRef<HTMLInputElement>(null);

  const [tool, setTool] = useState<Tool>('draw');
  const [color, setColor] = useState('#ff0000');
  const [brushSize, setBrushSize] = useState(4);
  const [fontSize, setFontSize] = useState(20);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  // History
  const [history, setHistory] = useState<ImageData[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);

  // Drawing state
  const isDrawingRef = useRef(false);
  const lastPosRef = useRef<Point>({ x: 0, y: 0 });

  // Crop state
  const [cropRect, setCropRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const cropStartRef = useRef<Point | null>(null);

  // Text state
  const [textPos, setTextPos] = useState<Point | null>(null);

  // Arrow state
  const arrowStartRef = useRef<Point | null>(null);

  // OCR menu state
  const [ocrMenuOpen, setOcrMenuOpen] = useState(false);
  const ocrMenuRef = useRef<HTMLDivElement>(null);

  // Load image onto canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !imageSrc) return;

    const img = new Image();
    img.onload = () => {
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0);
      pushHistory(ctx);
    };
    img.src = imageSrc;
  }, [imageSrc]);

  const pushHistory = useCallback((ctx: CanvasRenderingContext2D) => {
    const data = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
    setHistory((prev) => {
      const next = prev.slice(0, historyIdx + 1);
      next.push(data);
      return next;
    });
    setHistoryIdx((prev) => prev + 1);
  }, [historyIdx]);

  const undo = useCallback(() => {
    if (historyIdx <= 0) return;
    const newIdx = historyIdx - 1;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx || !history[newIdx]) return;
    ctx.putImageData(history[newIdx], 0, 0);
    setHistoryIdx(newIdx);
  }, [historyIdx, history]);

  const redo = useCallback(() => {
    if (historyIdx >= history.length - 1) return;
    const newIdx = historyIdx + 1;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx || !history[newIdx]) return;
    ctx.putImageData(history[newIdx], 0, 0);
    setHistoryIdx(newIdx);
  }, [historyIdx, history]);

  const resetImage = useCallback(() => {
    if (history.length === 0) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    ctx.putImageData(history[0], 0, 0);
    setHistory([history[0]]);
    setHistoryIdx(0);
  }, [history]);

  // — Get canvas coords from mouse event
  const getCanvasPos = useCallback((e: React.MouseEvent): Point => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  }, []);

  // — Mouse handlers
  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    const pos = getCanvasPos(e);
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;

    switch (tool) {
      case 'draw':
      case 'eraser':
        isDrawingRef.current = true;
        lastPosRef.current = pos;
        ctx.beginPath();
        ctx.moveTo(pos.x, pos.y);
        break;
      case 'crop':
        cropStartRef.current = pos;
        setCropRect(null);
        break;
      case 'arrow':
        arrowStartRef.current = pos;
        break;
      case 'text':
        setTextPos(pos);
        setTimeout(() => textInputRef.current?.focus(), 50);
        break;
      case 'blur': {
        isDrawingRef.current = true;
        lastPosRef.current = pos;
        break;
      }
    }
  }, [tool, getCanvasPos]);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    const pos = getCanvasPos(e);
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;

    switch (tool) {
      case 'draw':
        if (!isDrawingRef.current) return;
        ctx.strokeStyle = color;
        ctx.lineWidth = brushSize;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineTo(pos.x, pos.y);
        ctx.stroke();
        break;
      case 'eraser':
        if (!isDrawingRef.current) return;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = brushSize * 3;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineTo(pos.x, pos.y);
        ctx.stroke();
        break;
      case 'crop':
        if (!cropStartRef.current) return;
        setCropRect({
          x: Math.min(cropStartRef.current.x, pos.x),
          y: Math.min(cropStartRef.current.y, pos.y),
          w: Math.abs(pos.x - cropStartRef.current.x),
          h: Math.abs(pos.y - cropStartRef.current.y),
        });
        break;
      case 'blur':
        if (!isDrawingRef.current) return;
        pixelateArea(ctx, pos.x - 10, pos.y - 10, 20, 20);
        break;
    }
  }, [tool, color, brushSize, getCanvasPos]);

  const handleMouseUp = useCallback(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;

    if (tool === 'draw' || tool === 'eraser' || tool === 'blur') {
      if (isDrawingRef.current) {
        isDrawingRef.current = false;
        pushHistory(ctx);
      }
    }

    if (tool === 'arrow' && arrowStartRef.current) {
      // We need the current mouse pos — use lastPosRef as fallback
      // Arrow is drawn on mouseUp
    }
  }, [tool, pushHistory]);

  // Arrow: draw on canvas on mouseUp
  const handleCanvasMouseUp = useCallback((e: React.MouseEvent) => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const pos = getCanvasPos(e);

    if (tool === 'arrow' && arrowStartRef.current) {
      const start = arrowStartRef.current;
      drawArrow(ctx, start.x, start.y, pos.x, pos.y, color, brushSize);
      arrowStartRef.current = null;
      pushHistory(ctx);
      return;
    }

    handleMouseUp();
  }, [tool, color, brushSize, getCanvasPos, pushHistory, handleMouseUp]);

  // — Apply text
  const applyText = useCallback((text: string) => {
    if (!textPos || !text) { setTextPos(null); return; }
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    ctx.font = `bold ${fontSize}px sans-serif`;
    ctx.fillStyle = color;
    ctx.fillText(text, textPos.x, textPos.y + fontSize);
    pushHistory(ctx);
    setTextPos(null);
  }, [textPos, color, fontSize, pushHistory]);

  // — Apply crop
  const applyCrop = useCallback(() => {
    if (!cropRect) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const imageData = ctx.getImageData(cropRect.x, cropRect.y, cropRect.w, cropRect.h);
    canvas.width = cropRect.w;
    canvas.height = cropRect.h;
    ctx.putImageData(imageData, 0, 0);
    setCropRect(null);
    cropStartRef.current = null;
    pushHistory(ctx);
  }, [cropRect, pushHistory]);

  // — Save edited image as a separate file
  const saveImage = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setSaveStatus('saving');
    const dataUrl = canvas.toDataURL('image/png');
    try {
      await invoke('save_edited_image', { clipId, base64Data: dataUrl });
      setSaveStatus('saved');
      onSaved?.();
      setTimeout(() => setSaveStatus('idle'), 2000);
    } catch (e) {
      console.error('[ImageEditor] save failed:', e);
      setSaveStatus('error');
      setTimeout(() => setSaveStatus('idle'), 3000);
    }
  }, [clipId, onSaved]);

  // — Keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key === 'z') { e.preventDefault(); undo(); }
      if (e.ctrlKey && e.key === 'y') { e.preventDefault(); redo(); }
      if (e.ctrlKey && e.key === 's') { e.preventDefault(); saveImage(); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [undo, redo, saveImage]);

  // Close OCR menu on outside click
  useEffect(() => {
    if (!ocrMenuOpen) return;
    const handler = (e: MouseEvent) => {
      if (ocrMenuRef.current && !ocrMenuRef.current.contains(e.target as Node)) {
        setOcrMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [ocrMenuOpen]);

  const toolButtons: { id: Tool; icon: typeof IconPencil; label: string }[] = [
    { id: 'draw', icon: IconPencil, label: t('image_editor.tools.draw', 'Draw') },
    { id: 'eraser', icon: IconEraser, label: t('image_editor.tools.eraser', 'Eraser') },
    { id: 'text', icon: IconType, label: t('image_editor.tools.text', 'Text') },
    { id: 'crop', icon: IconCrop, label: t('image_editor.tools.crop', 'Crop') },
    { id: 'blur', icon: IconSquare, label: t('image_editor.tools.blur', 'Blur') },
    { id: 'arrow', icon: IconMoveRight, label: t('image_editor.tools.arrow', 'Arrow') },
  ];

  // Get canvas-relative position for overlays
  const getOverlayStyle = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !cropRect) return {};
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width / canvas.width;
    const scaleY = rect.height / canvas.height;
    return {
      left: cropRect.x * scaleX,
      top: cropRect.y * scaleY,
      width: cropRect.w * scaleX,
      height: cropRect.h * scaleY,
    };
  }, [cropRect]);

  const getTextInputStyle = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !textPos) return {};
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width / canvas.width;
    const scaleY = rect.height / canvas.height;
    return {
      left: textPos.x * scaleX,
      top: textPos.y * scaleY,
      fontSize: `${fontSize * scaleY}px`,
      color,
    };
  }, [textPos, fontSize, color]);

  return (
    <div className="cn-img-editor">
      {/* ── Toolbar ────────────────────────── */}
      <div className="cn-img-editor__toolbar">
        {toolButtons.map((tb) => {
          const Icon = tb.icon;
          return (
            <button
              key={tb.id}
              className={`cn-img-editor__tool-btn${tool === tb.id ? ' cn-img-editor__tool-btn--active' : ''}`}
              onClick={() => { setTool(tb.id); setCropRect(null); setTextPos(null); }}
              title={tb.label}
            >
              <Icon size={14} />
            </button>
          );
        })}

        <div className="cn-img-editor__sep" />

        <input
          type="color"
          className="cn-img-editor__color-input"
          value={color}
          onChange={(e) => setColor(e.target.value)}
          title={t('tooltips.color')}
        />

        <span className="cn-img-editor__size-label">{brushSize}</span>
        <input
          type="range"
          className="cn-img-editor__size-input"
          min={1}
          max={20}
          value={brushSize}
          onChange={(e) => setBrushSize(Number(e.target.value))}
          title={t('tooltips.brush_size')}
        />

        {tool === 'text' && (
          <>
            <div className="cn-img-editor__sep" />
            <span className="cn-img-editor__size-label">{fontSize}px</span>
            <input
              type="range"
              className="cn-img-editor__size-input"
              min={10}
              max={72}
              value={fontSize}
              onChange={(e) => setFontSize(Number(e.target.value))}
              title={t('tooltips.font_size')}
            />
          </>
        )}

        <div className="cn-img-editor__sep" />

        <button
          className="cn-img-editor__tool-btn"
          onClick={undo}
          disabled={historyIdx <= 0}
          title={t('tooltips.undo')}
        >
          <IconUndo size={14} />
        </button>
        <button
          className="cn-img-editor__tool-btn"
          onClick={redo}
          disabled={historyIdx >= history.length - 1}
          title={t('tooltips.redo')}
        >
          <IconRedo size={14} />
        </button>
        <button
          className="cn-img-editor__tool-btn"
          onClick={resetImage}
          title={t('tooltips.reset')}
        >
          <IconRotate size={14} />
        </button>

        <div className="cn-img-editor__sep" />

        <button
          className={`cn-img-editor__tool-btn${saveStatus === 'saved' ? ' cn-img-editor__tool-btn--saved' : saveStatus === 'error' ? ' cn-img-editor__tool-btn--error' : ''}`}
          onClick={saveImage}
          disabled={saveStatus === 'saving'}
          title={t('tooltips.save')}
        >
          <IconSave size={14} />
          {saveStatus === 'saving' && <span className="cn-img-editor__save-label">…</span>}
          {saveStatus === 'saved' && <span className="cn-img-editor__save-label">{t('image_editor.save_success', '✓')}</span>}
          {saveStatus === 'error' && <span className="cn-img-editor__save-label">{t('image_editor.save_error', '✗')}</span>}
        </button>
        {onOcr && (
          <div className="cn-img-editor__ocr-wrap" ref={ocrMenuRef}>
            <button
              className="cn-img-editor__tool-btn"
              onClick={() => {
                if (hasAiOcr) {
                  setOcrMenuOpen((v) => !v);
                } else {
                  onOcr('windows');
                }
              }}
              title={t('tooltips.ocr')}
            >
              <IconEye size={14} />
            </button>
            {ocrMenuOpen && (
              <div className="cn-img-editor__ocr-menu">
                <button
                  className="cn-img-editor__ocr-menu-item"
                  onClick={() => { setOcrMenuOpen(false); onOcr('windows'); }}
                >
                  Windows OCR
                </button>
                <button
                  className="cn-img-editor__ocr-menu-item"
                  onClick={() => { setOcrMenuOpen(false); onOcr('ai'); }}
                >
                  AI OCR
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Canvas ─────────────────────────── */}
      <div ref={wrapRef} className="cn-img-editor__canvas-wrap">
        <canvas
          ref={canvasRef}
          className="cn-img-editor__canvas"
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleCanvasMouseUp}
          onMouseLeave={handleMouseUp}
        />

        {/* Crop overlay */}
        {cropRect && cropRect.w > 5 && cropRect.h > 5 && (
          <>
            <div className="cn-img-editor__crop-overlay" style={getOverlayStyle()} />
            <div className="cn-img-editor__crop-actions">
              <button className="cn-img-editor__crop-btn" onClick={applyCrop}>
                <IconCrop size={12} /> {t('actions.apply', 'APPLY')}
              </button>
              <button className="cn-img-editor__crop-btn" onClick={() => setCropRect(null)}>
                {t('actions.cancel', 'CANCEL')}
              </button>
            </div>
          </>
        )}

        {/* Text input overlay */}
        {textPos && (
          <input
            ref={textInputRef}
            className="cn-img-editor__text-input"
            style={getTextInputStyle()}
            placeholder={t('actions.type_here')}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                applyText((e.target as HTMLInputElement).value);
              }
              if (e.key === 'Escape') setTextPos(null);
            }}
            onBlur={(e) => {
              if (e.target.value) applyText(e.target.value);
              else setTextPos(null);
            }}
          />
        )}
      </div>
    </div>
  );
}

// ── Canvas helper functions ──────────────────

function drawArrow(
  ctx: CanvasRenderingContext2D,
  fromX: number, fromY: number,
  toX: number, toY: number,
  color: string, lineWidth: number,
) {
  const headLen = Math.max(lineWidth * 4, 15);
  const angle = Math.atan2(toY - fromY, toX - fromX);

  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';

  // Line
  ctx.beginPath();
  ctx.moveTo(fromX, fromY);
  ctx.lineTo(toX, toY);
  ctx.stroke();

  // Arrowhead
  ctx.beginPath();
  ctx.moveTo(toX, toY);
  ctx.lineTo(
    toX - headLen * Math.cos(angle - Math.PI / 6),
    toY - headLen * Math.sin(angle - Math.PI / 6),
  );
  ctx.lineTo(
    toX - headLen * Math.cos(angle + Math.PI / 6),
    toY - headLen * Math.sin(angle + Math.PI / 6),
  );
  ctx.closePath();
  ctx.fill();
}

function pixelateArea(
  ctx: CanvasRenderingContext2D,
  x: number, y: number,
  w: number, h: number,
) {
  const px = 8; // pixel block size
  const sx = Math.max(0, Math.floor(x));
  const sy = Math.max(0, Math.floor(y));
  const sw = Math.min(ctx.canvas.width - sx, Math.ceil(w));
  const sh = Math.min(ctx.canvas.height - sy, Math.ceil(h));
  if (sw <= 0 || sh <= 0) return;

  const imageData = ctx.getImageData(sx, sy, sw, sh);
  const data = imageData.data;

  for (let py = 0; py < sh; py += px) {
    for (let px2 = 0; px2 < sw; px2 += px) {
      // Sample center pixel
      const cx = Math.min(px2 + Math.floor(px / 2), sw - 1);
      const cy = Math.min(py + Math.floor(px / 2), sh - 1);
      const idx = (cy * sw + cx) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const a = data[idx + 3];

      // Fill block
      for (let dy = 0; dy < px && py + dy < sh; dy++) {
        for (let dx = 0; dx < px && px2 + dx < sw; dx++) {
          const i = ((py + dy) * sw + (px2 + dx)) * 4;
          data[i] = r;
          data[i + 1] = g;
          data[i + 2] = b;
          data[i + 3] = a;
        }
      }
    }
  }

  ctx.putImageData(imageData, sx, sy);
}
