import { useRef, useState, useEffect, useCallback, type CSSProperties, type ComponentType, type MouseEvent as ReactMouseEvent } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { Circle, Hand, Slash, Square as SquareShapeIcon } from 'lucide-react';
import {
  IconPencil,
  IconType,
  IconCrop,
  IconSquare,
  IconMoveRight,
  IconUndo,
  IconRedo,
  IconSave,
  IconEye,
  IconRotate,
  IconEraser,
  IconZoomIn,
  IconZoomOut,
} from '../common/BrutalIcons';
import { useTranslation } from 'react-i18next';
import './ImageEditor.css';

type Tool = 'draw' | 'text' | 'crop' | 'blur' | 'arrow' | 'eraser' | 'hand' | 'line' | 'rect' | 'ellipse';
type PreviewShapeTool = 'arrow' | 'line' | 'rect' | 'ellipse';
type ToolbarMenu = 'annotate' | 'shapes' | 'style' | 'view';

interface ImageEditorProps {
  imageSrc: string;
  clipId: string;
  onOcr?: (provider: 'windows' | 'ai') => void;
  hasAiOcr?: boolean;
  onSaved?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  registerExportImage?: (exportImage: () => string | null) => void;
}

interface Point {
  x: number;
  y: number;
}

interface CanvasSize {
  width: number;
  height: number;
}

interface PanOrigin {
  clientX: number;
  clientY: number;
  scrollLeft: number;
  scrollTop: number;
}

interface TextDragOrigin {
  clientX: number;
  clientY: number;
  textPos: Point;
}

interface WrapViewport {
  scrollLeft: number;
  scrollTop: number;
  clientWidth: number;
  clientHeight: number;
}

interface TextPreviewMetrics {
  width: number;
  height: number;
  baseline: number;
}

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 6;
const LOUPE_SIZE = 132;
const LOUPE_SOURCE_SIZE = 36;
const TEXT_FRAME_PADDING_X = 10;
const TEXT_FRAME_PADDING_Y = 8;
const NAVIGATOR_MAX_WIDTH = 180;
const NAVIGATOR_MAX_HEIGHT = 120;
const AUTO_PAN_THRESHOLD = 44;
const ANNOTATION_TOOL_KEYS: Tool[] = ['draw', 'eraser', 'hand', 'text', 'crop', 'blur'];
const SHAPE_TOOL_KEYS: PreviewShapeTool[] = ['line', 'rect', 'ellipse', 'arrow'];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isFormFieldTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  const tagName = target.tagName.toLowerCase();
  return tagName === 'input' || tagName === 'textarea' || target.isContentEditable;
}

function measureTextPreview(text: string, fontSize: number): TextPreviewMetrics {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) {
    return {
      width: 140,
      height: fontSize + TEXT_FRAME_PADDING_Y * 2,
      baseline: fontSize + TEXT_FRAME_PADDING_Y,
    };
  }

  context.font = `700 ${fontSize}px "IBM Plex Sans"`;
  const content = text.trim().length > 0 ? text : 'Text';
  const measuredWidth = context.measureText(content).width;
  const width = Math.max(140, Math.ceil(measuredWidth + TEXT_FRAME_PADDING_X * 2));
  const height = Math.ceil(fontSize + TEXT_FRAME_PADDING_Y * 2);
  const baseline = TEXT_FRAME_PADDING_Y + fontSize;

  return { width, height, baseline };
}

function constrainShapePoint(
  tool: PreviewShapeTool | 'crop',
  start: Point,
  end: Point,
  shiftKey: boolean,
): Point {
  if (!shiftKey) {
    return end;
  }

  const deltaX = end.x - start.x;
  const deltaY = end.y - start.y;

  if (tool === 'line' || tool === 'arrow') {
    const distance = Math.sqrt(deltaX * deltaX + deltaY * deltaY);
    if (distance === 0) {
      return end;
    }

    const snappedAngle = Math.round(Math.atan2(deltaY, deltaX) / (Math.PI / 4)) * (Math.PI / 4);
    return {
      x: start.x + Math.cos(snappedAngle) * distance,
      y: start.y + Math.sin(snappedAngle) * distance,
    };
  }

  const size = Math.min(Math.abs(deltaX), Math.abs(deltaY));
  return {
    x: start.x + (deltaX < 0 ? -size : size),
    y: start.y + (deltaY < 0 ? -size : size),
  };
}

function drawArrow(
  ctx: CanvasRenderingContext2D,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  color: string,
  lineWidth: number,
) {
  const headLen = Math.max(lineWidth * 4, 15);
  const angle = Math.atan2(toY - fromY, toX - fromX);

  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';

  ctx.beginPath();
  ctx.moveTo(fromX, fromY);
  ctx.lineTo(toX, toY);
  ctx.stroke();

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

function drawRect(ctx: CanvasRenderingContext2D, start: Point, end: Point) {
  const x = Math.min(start.x, end.x);
  const y = Math.min(start.y, end.y);
  const width = Math.abs(end.x - start.x);
  const height = Math.abs(end.y - start.y);
  ctx.beginPath();
  ctx.rect(x, y, width, height);
  ctx.stroke();
}

function drawEllipse(ctx: CanvasRenderingContext2D, start: Point, end: Point) {
  const centerX = (start.x + end.x) / 2;
  const centerY = (start.y + end.y) / 2;
  const radiusX = Math.abs(end.x - start.x) / 2;
  const radiusY = Math.abs(end.y - start.y) / 2;
  ctx.beginPath();
  ctx.ellipse(centerX, centerY, radiusX, radiusY, 0, 0, Math.PI * 2);
  ctx.stroke();
}

function drawLine(ctx: CanvasRenderingContext2D, start: Point, end: Point) {
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  ctx.lineTo(end.x, end.y);
  ctx.stroke();
}

function drawPreviewShape(
  ctx: CanvasRenderingContext2D,
  tool: PreviewShapeTool,
  start: Point,
  end: Point,
  color: string,
  lineWidth: number,
) {
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (tool) {
    case 'line':
      drawLine(ctx, start, end);
      break;
    case 'rect':
      drawRect(ctx, start, end);
      break;
    case 'ellipse':
      drawEllipse(ctx, start, end);
      break;
    case 'arrow':
      drawArrow(ctx, start.x, start.y, end.x, end.y, color, lineWidth);
      break;
  }
}

function pixelateArea(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  const pixelBlockSize = 8;
  const startX = Math.max(0, Math.floor(x));
  const startY = Math.max(0, Math.floor(y));
  const safeWidth = Math.min(ctx.canvas.width - startX, Math.ceil(width));
  const safeHeight = Math.min(ctx.canvas.height - startY, Math.ceil(height));
  if (safeWidth <= 0 || safeHeight <= 0) {
    return;
  }

  const imageData = ctx.getImageData(startX, startY, safeWidth, safeHeight);
  const data = imageData.data;

  for (let blockY = 0; blockY < safeHeight; blockY += pixelBlockSize) {
    for (let blockX = 0; blockX < safeWidth; blockX += pixelBlockSize) {
      const sampleX = Math.min(blockX + Math.floor(pixelBlockSize / 2), safeWidth - 1);
      const sampleY = Math.min(blockY + Math.floor(pixelBlockSize / 2), safeHeight - 1);
      const sampleIndex = (sampleY * safeWidth + sampleX) * 4;
      const red = data[sampleIndex];
      const green = data[sampleIndex + 1];
      const blue = data[sampleIndex + 2];
      const alpha = data[sampleIndex + 3];

      for (let offsetY = 0; offsetY < pixelBlockSize && blockY + offsetY < safeHeight; offsetY++) {
        for (let offsetX = 0; offsetX < pixelBlockSize && blockX + offsetX < safeWidth; offsetX++) {
          const index = ((blockY + offsetY) * safeWidth + (blockX + offsetX)) * 4;
          data[index] = red;
          data[index + 1] = green;
          data[index + 2] = blue;
          data[index + 3] = alpha;
        }
      }
    }
  }

  ctx.putImageData(imageData, startX, startY);
}

export function ImageEditor({
  imageSrc,
  clipId,
  onOcr,
  hasAiOcr,
  onSaved,
  onDirtyChange,
  registerExportImage,
}: ImageEditorProps) {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const navigatorCanvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const toolbarMenuRef = useRef<HTMLDivElement>(null);
  const textInputRef = useRef<HTMLInputElement>(null);
  const loupeCanvasRef = useRef<HTMLCanvasElement>(null);
  const historyRef = useRef<ImageData[]>([]);
  const historyIdxRef = useRef(-1);
  const cropStartRef = useRef<Point | null>(null);
  const shapeStartRef = useRef<Point | null>(null);
  const textDragOriginRef = useRef<TextDragOrigin | null>(null);
  const navigatorDragRef = useRef(false);
  const ocrMenuRef = useRef<HTMLDivElement>(null);
  const panOriginRef = useRef<PanOrigin | null>(null);
  const isDrawingRef = useRef(false);
  const [tool, setTool] = useState<Tool>('draw');
  const [color, setColor] = useState('#ff4a4a');
  const [brushSize, setBrushSize] = useState(4);
  const [fontSize, setFontSize] = useState(20);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [history, setHistory] = useState<ImageData[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const [savedHistoryIdx, setSavedHistoryIdx] = useState(-1);
  const [canvasSize, setCanvasSize] = useState<CanvasSize>({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(1);
  const [fitMode, setFitMode] = useState(true);
  const [cropRect, setCropRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [textPos, setTextPos] = useState<Point | null>(null);
  const [textDraft, setTextDraft] = useState('');
  const [hoverPos, setHoverPos] = useState<Point | null>(null);
  const [ocrMenuOpen, setOcrMenuOpen] = useState(false);
  const [spacePressed, setSpacePressed] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [navigatorDragging, setNavigatorDragging] = useState(false);
  const [openMenu, setOpenMenu] = useState<ToolbarMenu | null>(null);
  const [wrapViewport, setWrapViewport] = useState<WrapViewport>({
    scrollLeft: 0,
    scrollTop: 0,
    clientWidth: 0,
    clientHeight: 0,
  });

  const effectiveTool: Tool = spacePressed ? 'hand' : tool;
  const displayedWidth = canvasSize.width * zoom;
  const displayedHeight = canvasSize.height * zoom;
  const dirty = historyIdx !== savedHistoryIdx;
  const navigatorScale = canvasSize.width > 0 && canvasSize.height > 0
    ? Math.min(
        NAVIGATOR_MAX_WIDTH / canvasSize.width,
        NAVIGATOR_MAX_HEIGHT / canvasSize.height,
        1,
      )
    : 1;
  const navigatorWidth = canvasSize.width > 0
    ? Math.max(1, Math.round(canvasSize.width * navigatorScale))
    : 0;
  const navigatorHeight = canvasSize.height > 0
    ? Math.max(1, Math.round(canvasSize.height * navigatorScale))
    : 0;
  const showNavigator =
    canvasSize.width > 0
    && wrapViewport.clientWidth > 0
    && (
      displayedWidth > wrapViewport.clientWidth + 24
      || displayedHeight > wrapViewport.clientHeight + 24
    );
  const currentCanvasPoint = effectiveTool === 'text' && textPos ? textPos : hoverPos;
  const canShowLoupe =
    currentCanvasPoint !== null
    && (effectiveTool === 'draw'
      || effectiveTool === 'eraser'
      || effectiveTool === 'blur'
      || effectiveTool === 'text'
      || effectiveTool === 'arrow'
      || effectiveTool === 'line'
      || effectiveTool === 'rect'
      || effectiveTool === 'ellipse')
    && zoom < 2.5;
  const textPreviewMetrics = textPos ? measureTextPreview(textDraft, fontSize) : null;

  const clearPreviewCanvas = useCallback(() => {
    const canvas = previewCanvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) {
      return;
    }

    context.clearRect(0, 0, canvas.width, canvas.height);
  }, []);

  const syncWrapViewport = useCallback(() => {
    const wrap = wrapRef.current;
    if (!wrap) {
      return;
    }

    setWrapViewport((current) => {
      const next: WrapViewport = {
        scrollLeft: wrap.scrollLeft,
        scrollTop: wrap.scrollTop,
        clientWidth: wrap.clientWidth,
        clientHeight: wrap.clientHeight,
      };

      if (
        current.scrollLeft === next.scrollLeft
        && current.scrollTop === next.scrollTop
        && current.clientWidth === next.clientWidth
        && current.clientHeight === next.clientHeight
      ) {
        return current;
      }

      return next;
    });
  }, []);

  const autoPanViewport = useCallback((clientX: number, clientY: number) => {
    const wrap = wrapRef.current;
    if (!wrap) {
      return;
    }

    const rect = wrap.getBoundingClientRect();
    let deltaX = 0;
    let deltaY = 0;

    if (clientX < rect.left + AUTO_PAN_THRESHOLD) {
      deltaX = -Math.max(18, Math.round((rect.left + AUTO_PAN_THRESHOLD - clientX) / 2));
    } else if (clientX > rect.right - AUTO_PAN_THRESHOLD) {
      deltaX = Math.max(18, Math.round((clientX - (rect.right - AUTO_PAN_THRESHOLD)) / 2));
    }

    if (clientY < rect.top + AUTO_PAN_THRESHOLD) {
      deltaY = -Math.max(18, Math.round((rect.top + AUTO_PAN_THRESHOLD - clientY) / 2));
    } else if (clientY > rect.bottom - AUTO_PAN_THRESHOLD) {
      deltaY = Math.max(18, Math.round((clientY - (rect.bottom - AUTO_PAN_THRESHOLD)) / 2));
    }

    if (deltaX === 0 && deltaY === 0) {
      return;
    }

    wrap.scrollLeft += deltaX;
    wrap.scrollTop += deltaY;
    syncWrapViewport();
  }, [syncWrapViewport]);

  const commitHistory = useCallback((nextHistory: ImageData[], nextIdx: number) => {
    historyRef.current = nextHistory;
    historyIdxRef.current = nextIdx;
    setHistory(nextHistory);
    setHistoryIdx(nextIdx);
  }, []);

  const replaceCanvasFromImageData = useCallback((imageData: ImageData) => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) {
      return;
    }

    if (canvas.width !== imageData.width || canvas.height !== imageData.height) {
      canvas.width = imageData.width;
      canvas.height = imageData.height;
    }

    context.putImageData(imageData, 0, 0);
    setCanvasSize({ width: imageData.width, height: imageData.height });
  }, []);

  const pushHistory = useCallback((context: CanvasRenderingContext2D) => {
    const snapshot = context.getImageData(0, 0, context.canvas.width, context.canvas.height);
    const nextHistory = historyRef.current.slice(0, historyIdxRef.current + 1);
    nextHistory.push(snapshot);
    commitHistory(nextHistory, nextHistory.length - 1);
  }, [commitHistory]);

  const applyHistoryIndex = useCallback((nextIdx: number) => {
    const snapshot = historyRef.current[nextIdx];
    if (!snapshot) {
      return;
    }

    clearPreviewCanvas();
    replaceCanvasFromImageData(snapshot);
    historyIdxRef.current = nextIdx;
    setHistory(historyRef.current);
    setHistoryIdx(nextIdx);
    setCropRect(null);
    setTextPos(null);
    setTextDraft('');
  }, [clearPreviewCanvas, replaceCanvasFromImageData]);

  const exportCanvasImage = useCallback((): string | null => {
    const canvas = canvasRef.current;
    if (!canvas || canvas.width <= 0 || canvas.height <= 0) {
      return null;
    }

    const dataUrl = canvas.toDataURL('image/png');
    const prefix = 'data:image/png;base64,';
    if (!dataUrl.startsWith(prefix) || dataUrl.length <= prefix.length) {
      return null;
    }

    return dataUrl;
  }, []);

  const computeFitZoom = useCallback(() => {
    const wrap = wrapRef.current;
    if (!wrap || canvasSize.width <= 0 || canvasSize.height <= 0) {
      return 1;
    }

    const usableWidth = Math.max(wrap.clientWidth - 24, 120);
    const usableHeight = Math.max(wrap.clientHeight - 24, 120);
    const rawZoom = Math.min(usableWidth / canvasSize.width, usableHeight / canvasSize.height);
    return clamp(rawZoom, ZOOM_MIN, 4);
  }, [canvasSize.height, canvasSize.width]);

  const applyFitZoom = useCallback(() => {
    setZoom(computeFitZoom());
    setFitMode(true);
  }, [computeFitZoom]);

  const changeZoom = useCallback((direction: 'in' | 'out') => {
    setFitMode(false);
    setZoom((current) => {
      const next = direction === 'in' ? current * 1.25 : current / 1.25;
      return clamp(Number(next.toFixed(2)), ZOOM_MIN, ZOOM_MAX);
    });
  }, []);

  const resetZoom = useCallback(() => {
    setFitMode(false);
    setZoom(1);
  }, []);

  const loadImage = useCallback((img: HTMLImageElement) => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) {
      return;
    }

    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    canvas.width = width;
    canvas.height = height;
    context.clearRect(0, 0, width, height);
    context.drawImage(img, 0, 0, width, height);

    const snapshot = context.getImageData(0, 0, width, height);
    commitHistory([snapshot], 0);
    setSavedHistoryIdx(0);
    setCanvasSize({ width, height });
    setCropRect(null);
    setTextPos(null);
    setTextDraft('');
    setHoverPos(null);
    setIsPanning(false);
    panOriginRef.current = null;
    clearPreviewCanvas();
    if (wrapRef.current) {
      wrapRef.current.scrollLeft = 0;
      wrapRef.current.scrollTop = 0;
    }
    syncWrapViewport();
  }, [clearPreviewCanvas, commitHistory, syncWrapViewport]);

  const loadBitmap = useCallback((bitmap: ImageBitmap) => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) {
      return;
    }

    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    context.clearRect(0, 0, bitmap.width, bitmap.height);
    context.drawImage(bitmap, 0, 0, bitmap.width, bitmap.height);

    const snapshot = context.getImageData(0, 0, bitmap.width, bitmap.height);
    commitHistory([snapshot], 0);
    setSavedHistoryIdx(0);
    setCanvasSize({ width: bitmap.width, height: bitmap.height });
    setCropRect(null);
    setTextPos(null);
    setTextDraft('');
    setHoverPos(null);
    setIsPanning(false);
    panOriginRef.current = null;
    clearPreviewCanvas();
    if (wrapRef.current) {
      wrapRef.current.scrollLeft = 0;
      wrapRef.current.scrollTop = 0;
    }
    syncWrapViewport();
  }, [clearPreviewCanvas, commitHistory, syncWrapViewport]);

  const saveImage = useCallback(async () => {
    const dataUrl = exportCanvasImage();
    if (!dataUrl) {
      setSaveStatus('error');
      window.setTimeout(() => setSaveStatus('idle'), 3000);
      return;
    }

    setSaveStatus('saving');
    try {
      await invoke('save_edited_image', { clipId, base64Data: dataUrl });
      setSavedHistoryIdx(historyIdxRef.current);
      setSaveStatus('saved');
      onSaved?.();
      window.setTimeout(() => setSaveStatus('idle'), 2000);
    } catch (error) {
      console.error('[ImageEditor] save failed:', error);
      setSaveStatus('error');
      window.setTimeout(() => setSaveStatus('idle'), 3000);
    }
  }, [clipId, exportCanvasImage, onSaved]);

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) {
      return;
    }

    canvas.width = canvasSize.width;
    canvas.height = canvasSize.height;
    clearPreviewCanvas();
  }, [canvasSize.height, canvasSize.width, clearPreviewCanvas]);

  useEffect(() => {
    if (!imageSrc) {
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;
    let bitmap: ImageBitmap | null = null;

    const loadViaImageElement = async (src: string) => {
      const img = new Image();
      img.decoding = 'async';
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Image decode failed'));
        img.src = src;
      });
      if (!cancelled) {
        loadImage(img);
      }
    };

    const loadViaBlobUrl = async () => {
      const response = await fetch(imageSrc);
      const blob = await response.blob();
      objectUrl = URL.createObjectURL(blob);
      await loadViaImageElement(objectUrl);
    };

    const loadViaBitmap = async () => {
      const response = await fetch(imageSrc);
      const blob = await response.blob();
      if (typeof createImageBitmap !== 'function') {
        throw new Error('createImageBitmap unavailable');
      }
      const decoded = await createImageBitmap(blob);
      if (cancelled) {
        decoded.close();
        return;
      }
      bitmap = decoded;
      loadBitmap(decoded);
    };

    const loadSource = async () => {
      const attempts: Array<() => Promise<void>> = [() => loadViaImageElement(imageSrc)];

      if (imageSrc.startsWith('data:image/')) {
        attempts.push(loadViaBlobUrl, loadViaBitmap);
      }

      let lastError: unknown = null;

      for (const attempt of attempts) {
        try {
          await attempt();
          return;
        } catch (error) {
          lastError = error;
        }
      }

      console.error('[ImageEditor] image load failed:', lastError);
    };

    void loadSource();

    return () => {
      cancelled = true;
      bitmap?.close();
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [imageSrc, loadBitmap, loadImage]);

  useEffect(() => {
    if (fitMode) {
      setZoom(computeFitZoom());
    }
  }, [fitMode, computeFitZoom, canvasSize.width, canvasSize.height]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || typeof ResizeObserver === 'undefined') {
      return;
    }

    const observer = new ResizeObserver(() => {
      if (fitMode) {
        setZoom(computeFitZoom());
      }
      syncWrapViewport();
    });
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [computeFitZoom, fitMode, syncWrapViewport]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) {
      return;
    }

    const handleScroll = () => {
      syncWrapViewport();
    };

    syncWrapViewport();
    wrap.addEventListener('scroll', handleScroll, { passive: true });
    return () => wrap.removeEventListener('scroll', handleScroll);
  }, [syncWrapViewport]);

  useEffect(() => {
    syncWrapViewport();
  }, [displayedHeight, displayedWidth, syncWrapViewport]);

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  useEffect(() => {
    if (!registerExportImage) {
      return;
    }
    registerExportImage(exportCanvasImage);
  }, [exportCanvasImage, registerExportImage]);

  useEffect(() => {
    if (!dirty) {
      return;
    }

    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (!isFormFieldTarget(event.target) && event.code === 'Space') {
        event.preventDefault();
        setSpacePressed(true);
        return;
      }

      if (event.ctrlKey && event.key === 'z') {
        event.preventDefault();
        if (historyIdxRef.current > 0) {
          applyHistoryIndex(historyIdxRef.current - 1);
        }
      }
      if (event.ctrlKey && event.key === 'y') {
        event.preventDefault();
        if (historyIdxRef.current < historyRef.current.length - 1) {
          applyHistoryIndex(historyIdxRef.current + 1);
        }
      }
      if (event.ctrlKey && event.key === 's') {
        event.preventDefault();
        void saveImage();
      }
      if (event.ctrlKey && (event.key === '+' || event.key === '=')) {
        event.preventDefault();
        changeZoom('in');
      }
      if (event.ctrlKey && event.key === '-') {
        event.preventDefault();
        changeZoom('out');
      }
      if (event.ctrlKey && event.key === '0') {
        event.preventDefault();
        applyFitZoom();
      }
    };

    const releaseSpace = (event: KeyboardEvent) => {
      if (event.code === 'Space') {
        setSpacePressed(false);
      }
    };

    window.addEventListener('keydown', handler);
    window.addEventListener('keyup', releaseSpace);
    return () => {
      window.removeEventListener('keydown', handler);
      window.removeEventListener('keyup', releaseSpace);
    };
  }, [applyFitZoom, applyHistoryIndex, changeZoom, saveImage]);

  useEffect(() => {
    if (!ocrMenuOpen) {
      return;
    }

    const handler = (event: MouseEvent) => {
      if (ocrMenuRef.current && !ocrMenuRef.current.contains(event.target as Node)) {
        setOcrMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [ocrMenuOpen]);

  useEffect(() => {
    if (!openMenu) {
      return;
    }

    const handler = (event: MouseEvent) => {
      if (toolbarMenuRef.current && !toolbarMenuRef.current.contains(event.target as Node)) {
        setOpenMenu(null);
      }
    };

    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [openMenu]);

  useEffect(() => {
    const handleMove = (event: MouseEvent) => {
      const origin = textDragOriginRef.current;
      if (!origin || !textPreviewMetrics) {
        return;
      }

      autoPanViewport(event.clientX, event.clientY);

      const nextX = clamp(
        origin.textPos.x + (event.clientX - origin.clientX) / zoom,
        0,
        Math.max(0, canvasSize.width - textPreviewMetrics.width),
      );
      const nextY = clamp(
        origin.textPos.y + (event.clientY - origin.clientY) / zoom,
        0,
        Math.max(0, canvasSize.height - textPreviewMetrics.height),
      );

      setTextPos({ x: nextX, y: nextY });
    };

    const handleUp = () => {
      textDragOriginRef.current = null;
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [autoPanViewport, canvasSize.height, canvasSize.width, textPreviewMetrics, zoom]);

  useEffect(() => {
    if (!canShowLoupe || !currentCanvasPoint) {
      return;
    }

    const sourceCanvas = canvasRef.current;
    const loupeCanvas = loupeCanvasRef.current;
    const loupeContext = loupeCanvas?.getContext('2d');
    if (!sourceCanvas || !loupeCanvas || !loupeContext) {
      return;
    }

    const rootStyles = getComputedStyle(document.documentElement);
    const loupeBackground = rootStyles.getPropertyValue('--bg-main').trim();
    const loupeCrosshair = rootStyles.getPropertyValue('--border').trim() || rootStyles.getPropertyValue('--text-main').trim();

    loupeContext.clearRect(0, 0, loupeCanvas.width, loupeCanvas.height);
    loupeContext.imageSmoothingEnabled = false;
    if (loupeBackground) {
      loupeContext.fillStyle = loupeBackground;
      loupeContext.fillRect(0, 0, loupeCanvas.width, loupeCanvas.height);
    }

    const sampleSize = Math.min(LOUPE_SOURCE_SIZE, sourceCanvas.width, sourceCanvas.height);
    const halfSample = sampleSize / 2;
    const sampleX = clamp(currentCanvasPoint.x - halfSample, 0, Math.max(0, sourceCanvas.width - sampleSize));
    const sampleY = clamp(currentCanvasPoint.y - halfSample, 0, Math.max(0, sourceCanvas.height - sampleSize));

    loupeContext.drawImage(
      sourceCanvas,
      sampleX,
      sampleY,
      sampleSize,
      sampleSize,
      0,
      0,
      loupeCanvas.width,
      loupeCanvas.height,
    );

    if (loupeCrosshair) {
      loupeContext.strokeStyle = loupeCrosshair;
      loupeContext.lineWidth = 2;
      loupeContext.beginPath();
      loupeContext.moveTo(loupeCanvas.width / 2, 0);
      loupeContext.lineTo(loupeCanvas.width / 2, loupeCanvas.height);
      loupeContext.moveTo(0, loupeCanvas.height / 2);
      loupeContext.lineTo(loupeCanvas.width, loupeCanvas.height / 2);
      loupeContext.stroke();
    }
  }, [canShowLoupe, currentCanvasPoint, history]);

  useEffect(() => {
    const sourceCanvas = canvasRef.current;
    const navigatorCanvas = navigatorCanvasRef.current;
    const navigatorContext = navigatorCanvas?.getContext('2d');
    if (!showNavigator || !sourceCanvas || !navigatorCanvas || !navigatorContext || navigatorWidth <= 0 || navigatorHeight <= 0) {
      return;
    }

    if (navigatorCanvas.width !== navigatorWidth) {
      navigatorCanvas.width = navigatorWidth;
    }
    if (navigatorCanvas.height !== navigatorHeight) {
      navigatorCanvas.height = navigatorHeight;
    }

    navigatorContext.clearRect(0, 0, navigatorWidth, navigatorHeight);
    navigatorContext.imageSmoothingEnabled = true;
    navigatorContext.drawImage(
      sourceCanvas,
      0,
      0,
      sourceCanvas.width,
      sourceCanvas.height,
      0,
      0,
      navigatorWidth,
      navigatorHeight,
    );
  }, [history, navigatorHeight, navigatorWidth, showNavigator]);

  const getCanvasPos = useCallback((event: React.MouseEvent): Point => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return { x: 0, y: 0 };
    }

    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    };
  }, []);

  const undo = useCallback(() => {
    if (historyIdxRef.current <= 0) {
      return;
    }
    applyHistoryIndex(historyIdxRef.current - 1);
  }, [applyHistoryIndex]);

  const redo = useCallback(() => {
    if (historyIdxRef.current >= historyRef.current.length - 1) {
      return;
    }
    applyHistoryIndex(historyIdxRef.current + 1);
  }, [applyHistoryIndex]);

  const resetImage = useCallback(() => {
    const baseSnapshot = historyRef.current[0];
    if (!baseSnapshot) {
      return;
    }

    clearPreviewCanvas();
    replaceCanvasFromImageData(baseSnapshot);
    commitHistory([baseSnapshot], 0);
    setSavedHistoryIdx(0);
    setCropRect(null);
    setTextPos(null);
    setTextDraft('');
  }, [clearPreviewCanvas, commitHistory, replaceCanvasFromImageData]);

  const applyText = useCallback((value: string) => {
    const text = value.trim();
    if (!textPos || !text) {
      setTextPos(null);
      setTextDraft('');
      return;
    }

    const context = canvasRef.current?.getContext('2d');
    if (!context) {
      return;
    }

    context.font = `700 ${fontSize}px "IBM Plex Sans"`;
    context.fillStyle = color;
    context.fillText(text, textPos.x, textPos.y + fontSize);
    pushHistory(context);
    setTextPos(null);
    setTextDraft('');
  }, [color, fontSize, pushHistory, textPos]);

  const applyCrop = useCallback(() => {
    if (!cropRect || cropRect.w <= 0 || cropRect.h <= 0) {
      return;
    }

    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) {
      return;
    }

    const imageData = context.getImageData(cropRect.x, cropRect.y, cropRect.w, cropRect.h);
    canvas.width = cropRect.w;
    canvas.height = cropRect.h;
    context.putImageData(imageData, 0, 0);
    setCanvasSize({ width: cropRect.w, height: cropRect.h });
    setCropRect(null);
    cropStartRef.current = null;
    clearPreviewCanvas();
    pushHistory(context);
  }, [clearPreviewCanvas, cropRect, pushHistory]);

  const beginPanning = useCallback((event: ReactMouseEvent<HTMLCanvasElement>) => {
    const wrap = wrapRef.current;
    if (!wrap) {
      return;
    }

    panOriginRef.current = {
      clientX: event.clientX,
      clientY: event.clientY,
      scrollLeft: wrap.scrollLeft,
      scrollTop: wrap.scrollTop,
    };
    setIsPanning(true);
    setHoverPos(null);
  }, []);

  const stopPanning = useCallback(() => {
    panOriginRef.current = null;
    setIsPanning(false);
  }, []);

  const handleMouseDown = useCallback((event: ReactMouseEvent<HTMLCanvasElement>) => {
    if (event.button !== 0 && event.button !== 1) {
      return;
    }

    event.preventDefault();

    if (event.button === 1 || effectiveTool === 'hand') {
      beginPanning(event);
      return;
    }

    const context = canvasRef.current?.getContext('2d');
    if (!context) {
      return;
    }

    const pos = getCanvasPos(event);
    setHoverPos(pos);

    switch (effectiveTool) {
      case 'draw':
        context.strokeStyle = color;
        context.lineWidth = brushSize;
        context.lineCap = 'round';
        context.lineJoin = 'round';
        context.beginPath();
        context.moveTo(pos.x, pos.y);
        isDrawingRef.current = true;
        break;
      case 'eraser':
        context.globalCompositeOperation = 'destination-out';
        context.lineWidth = brushSize * 2;
        context.lineCap = 'round';
        context.lineJoin = 'round';
        context.beginPath();
        context.moveTo(pos.x, pos.y);
        isDrawingRef.current = true;
        break;
      case 'blur':
        isDrawingRef.current = true;
        pixelateArea(context, pos.x - brushSize * 2, pos.y - brushSize * 2, brushSize * 4, brushSize * 4);
        break;
      case 'crop':
        cropStartRef.current = pos;
        setCropRect({ x: pos.x, y: pos.y, w: 0, h: 0 });
        break;
      case 'arrow':
      case 'line':
      case 'rect':
      case 'ellipse':
        shapeStartRef.current = pos;
        clearPreviewCanvas();
        break;
      case 'text':
        setTextPos(pos);
        setTextDraft('');
        window.setTimeout(() => textInputRef.current?.focus(), 0);
        break;
    }
  }, [beginPanning, brushSize, clearPreviewCanvas, color, effectiveTool, getCanvasPos]);

  const handleMouseMove = useCallback((event: ReactMouseEvent<HTMLCanvasElement>) => {
    if (effectiveTool === 'hand' && isPanning) {
      const wrap = wrapRef.current;
      const origin = panOriginRef.current;
      if (!wrap || !origin) {
        return;
      }

      wrap.scrollLeft = origin.scrollLeft - (event.clientX - origin.clientX);
      wrap.scrollTop = origin.scrollTop - (event.clientY - origin.clientY);
      syncWrapViewport();
      return;
    }

    const shouldAutoPan =
      ((effectiveTool === 'draw' || effectiveTool === 'eraser' || effectiveTool === 'blur') && isDrawingRef.current)
      || (effectiveTool === 'crop' && cropStartRef.current !== null)
      || (
        (effectiveTool === 'arrow' || effectiveTool === 'line' || effectiveTool === 'rect' || effectiveTool === 'ellipse')
        && shapeStartRef.current !== null
      );
    if (shouldAutoPan) {
      autoPanViewport(event.clientX, event.clientY);
    }

    const context = canvasRef.current?.getContext('2d');
    const pos = getCanvasPos(event);
    setHoverPos(pos);

    if (!context) {
      return;
    }

    switch (effectiveTool) {
      case 'draw':
        if (!isDrawingRef.current) {
          return;
        }
        context.globalCompositeOperation = 'source-over';
        context.lineTo(pos.x, pos.y);
        context.stroke();
        break;
      case 'eraser':
        if (!isDrawingRef.current) {
          return;
        }
        context.lineTo(pos.x, pos.y);
        context.stroke();
        break;
      case 'blur':
        if (!isDrawingRef.current) {
          return;
        }
        pixelateArea(context, pos.x - brushSize * 2, pos.y - brushSize * 2, brushSize * 4, brushSize * 4);
        break;
      case 'crop':
        if (!cropStartRef.current) {
          return;
        }
        const cropEnd = constrainShapePoint('crop', cropStartRef.current, pos, event.shiftKey);
        setCropRect({
          x: Math.min(cropStartRef.current.x, cropEnd.x),
          y: Math.min(cropStartRef.current.y, cropEnd.y),
          w: Math.abs(cropEnd.x - cropStartRef.current.x),
          h: Math.abs(cropEnd.y - cropStartRef.current.y),
        });
        break;
      case 'arrow':
      case 'line':
      case 'rect':
      case 'ellipse': {
        if (!shapeStartRef.current) {
          return;
        }

        const previewContext = previewCanvasRef.current?.getContext('2d');
        if (!previewContext) {
          return;
        }

        const shapeEnd = constrainShapePoint(effectiveTool, shapeStartRef.current, pos, event.shiftKey);
        clearPreviewCanvas();
        drawPreviewShape(previewContext, effectiveTool, shapeStartRef.current, shapeEnd, color, brushSize);
        break;
      }
      default:
        break;
    }
  }, [autoPanViewport, brushSize, clearPreviewCanvas, color, effectiveTool, getCanvasPos, isPanning, syncWrapViewport]);

  const handleMouseUp = useCallback((event?: ReactMouseEvent<HTMLCanvasElement>) => {
    const context = canvasRef.current?.getContext('2d');
    if (!context) {
      return;
    }

    if (isPanning) {
      stopPanning();
      return;
    }

    if (effectiveTool === 'draw' || effectiveTool === 'eraser' || effectiveTool === 'blur') {
      if (isDrawingRef.current) {
        isDrawingRef.current = false;
        context.globalCompositeOperation = 'source-over';
        pushHistory(context);
      }
      return;
    }

    if (
      event
      && shapeStartRef.current
      && (effectiveTool === 'arrow' || effectiveTool === 'line' || effectiveTool === 'rect' || effectiveTool === 'ellipse')
    ) {
      const pos = constrainShapePoint(effectiveTool, shapeStartRef.current, getCanvasPos(event), event.shiftKey);
      clearPreviewCanvas();
      drawPreviewShape(context, effectiveTool, shapeStartRef.current, pos, color, brushSize);
      shapeStartRef.current = null;
      pushHistory(context);
      return;
    }

    shapeStartRef.current = null;
    clearPreviewCanvas();
  }, [brushSize, clearPreviewCanvas, color, effectiveTool, getCanvasPos, isPanning, pushHistory, stopPanning]);

  const handleCanvasMouseLeave = useCallback(() => {
    setHoverPos(null);
    clearPreviewCanvas();
    shapeStartRef.current = null;

    if (effectiveTool !== 'crop') {
      handleMouseUp();
    }
  }, [clearPreviewCanvas, effectiveTool, handleMouseUp]);

  const getCropOverlayStyle = useCallback((): CSSProperties | undefined => {
    if (!cropRect) {
      return undefined;
    }

    return {
      left: `${cropRect.x * zoom}px`,
      top: `${cropRect.y * zoom}px`,
      width: `${cropRect.w * zoom}px`,
      height: `${cropRect.h * zoom}px`,
    };
  }, [cropRect, zoom]);

  const getCropActionsStyle = useCallback((): CSSProperties | undefined => {
    if (!cropRect) {
      return undefined;
    }

    const cropBottom = (cropRect.y + cropRect.h) * zoom + 8;
    const cropTop = cropRect.y * zoom;
    const top = cropTop < 40 ? cropBottom : Math.max(4, cropTop - 36);

    return {
      left: `${cropRect.x * zoom}px`,
      top: `${top}px`,
    };
  }, [cropRect, zoom]);

  const getTextPreviewStyle = useCallback((): CSSProperties | undefined => {
    if (!textPos || !textPreviewMetrics) {
      return undefined;
    }

    return {
      left: `${textPos.x * zoom}px`,
      top: `${textPos.y * zoom}px`,
      width: `${textPreviewMetrics.width * zoom}px`,
      height: `${textPreviewMetrics.height * zoom}px`,
      fontSize: `${fontSize * zoom}px`,
    };
  }, [fontSize, textPos, textPreviewMetrics, zoom]);

  const getTextBaselineStyle = useCallback((): CSSProperties | undefined => {
    if (!textPos || !textPreviewMetrics) {
      return undefined;
    }

    return {
      top: `${(textPos.y + textPreviewMetrics.baseline) * zoom}px`,
      left: `${textPos.x * zoom}px`,
      width: `${textPreviewMetrics.width * zoom}px`,
    };
  }, [textPos, textPreviewMetrics, zoom]);

  const getTextInputStyle = useCallback((): CSSProperties | undefined => {
    if (!textPos || !textPreviewMetrics) {
      return undefined;
    }

    return {
      left: `${textPos.x * zoom}px`,
      top: `${textPos.y * zoom}px`,
      width: `${textPreviewMetrics.width * zoom}px`,
      minHeight: `${textPreviewMetrics.height * zoom}px`,
      fontSize: `${fontSize * zoom}px`,
      lineHeight: `${textPreviewMetrics.height * zoom}px`,
      padding: `${Math.max(4, TEXT_FRAME_PADDING_Y * zoom * 0.5)}px ${Math.max(6, TEXT_FRAME_PADDING_X * zoom * 0.5)}px`,
      color,
    };
  }, [color, fontSize, textPos, textPreviewMetrics, zoom]);

  const getTextDragHandleStyle = useCallback((): CSSProperties | undefined => {
    if (!textPos) {
      return undefined;
    }

    return {
      left: `${Math.max(0, textPos.x * zoom)}px`,
      top: `${Math.max(0, textPos.y * zoom - 26)}px`,
    };
  }, [textPos, zoom]);

  const getLoupeStyle = useCallback((): CSSProperties | undefined => {
    if (!canShowLoupe || !currentCanvasPoint) {
      return undefined;
    }

    const pointX = currentCanvasPoint.x * zoom;
    const pointY = currentCanvasPoint.y * zoom;
    const maxLeft = Math.max(8, displayedWidth - LOUPE_SIZE - 8);
    const maxTop = Math.max(8, displayedHeight - (LOUPE_SIZE + 24) - 8);

    return {
      left: `${clamp(pointX + 16, 8, maxLeft)}px`,
      top: `${clamp(pointY + 16, 8, maxTop)}px`,
    };
  }, [canShowLoupe, currentCanvasPoint, displayedHeight, displayedWidth, zoom]);

  const getNavigatorViewportStyle = useCallback((): CSSProperties | undefined => {
    if (
      !showNavigator
      || canvasSize.width <= 0
      || canvasSize.height <= 0
      || navigatorWidth <= 0
      || navigatorHeight <= 0
      || zoom <= 0
    ) {
      return undefined;
    }

    const visibleWidth = Math.min(canvasSize.width, wrapViewport.clientWidth / zoom);
    const visibleHeight = Math.min(canvasSize.height, wrapViewport.clientHeight / zoom);
    const scaleX = navigatorWidth / canvasSize.width;
    const scaleY = navigatorHeight / canvasSize.height;
    const width = clamp(visibleWidth * scaleX, 18, navigatorWidth);
    const height = clamp(visibleHeight * scaleY, 18, navigatorHeight);
    const left = clamp((wrapViewport.scrollLeft / zoom) * scaleX, 0, Math.max(0, navigatorWidth - width));
    const top = clamp((wrapViewport.scrollTop / zoom) * scaleY, 0, Math.max(0, navigatorHeight - height));

    return {
      left: `${left}px`,
      top: `${top}px`,
      width: `${width}px`,
      height: `${height}px`,
    };
  }, [
    canvasSize.height,
    canvasSize.width,
    navigatorHeight,
    navigatorWidth,
    showNavigator,
    wrapViewport.clientHeight,
    wrapViewport.clientWidth,
    wrapViewport.scrollLeft,
    wrapViewport.scrollTop,
    zoom,
  ]);

  const scrollNavigatorToClient = useCallback((clientX: number, clientY: number) => {
    const wrap = wrapRef.current;
    const navigatorCanvas = navigatorCanvasRef.current;
    if (
      !wrap
      || !navigatorCanvas
      || canvasSize.width <= 0
      || canvasSize.height <= 0
      || navigatorWidth <= 0
      || navigatorHeight <= 0
      || zoom <= 0
    ) {
      return;
    }

    const rect = navigatorCanvas.getBoundingClientRect();
    const offsetX = clamp(clientX - rect.left, 0, rect.width);
    const offsetY = clamp(clientY - rect.top, 0, rect.height);
    const imageX = (offsetX / rect.width) * canvasSize.width;
    const imageY = (offsetY / rect.height) * canvasSize.height;
    const nextScrollLeft = clamp(imageX * zoom - wrap.clientWidth / 2, 0, Math.max(0, displayedWidth - wrap.clientWidth));
    const nextScrollTop = clamp(imageY * zoom - wrap.clientHeight / 2, 0, Math.max(0, displayedHeight - wrap.clientHeight));

    wrap.scrollLeft = nextScrollLeft;
    wrap.scrollTop = nextScrollTop;
    syncWrapViewport();
  }, [
    canvasSize.height,
    canvasSize.width,
    displayedHeight,
    displayedWidth,
    navigatorHeight,
    navigatorWidth,
    syncWrapViewport,
    zoom,
  ]);

  const handleNavigatorMouseDown = useCallback((event: ReactMouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    navigatorDragRef.current = true;
    setNavigatorDragging(true);
    scrollNavigatorToClient(event.clientX, event.clientY);
  }, [scrollNavigatorToClient]);

  useEffect(() => {
    const handleMove = (event: MouseEvent) => {
      if (!navigatorDragRef.current) {
        return;
      }
      scrollNavigatorToClient(event.clientX, event.clientY);
    };

    const handleUp = () => {
      if (!navigatorDragRef.current) {
        return;
      }
      navigatorDragRef.current = false;
      setNavigatorDragging(false);
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [scrollNavigatorToClient]);

  const startTextDrag = useCallback((event: ReactMouseEvent<HTMLButtonElement>) => {
    if (!textPos) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    textDragOriginRef.current = {
      clientX: event.clientX,
      clientY: event.clientY,
      textPos,
    };
    textInputRef.current?.focus();
  }, [textPos]);

  const handleSelectTool = useCallback((nextTool: Tool) => {
    setTool(nextTool);
    setCropRect(null);
    setTextPos(null);
    setTextDraft('');
    clearPreviewCanvas();
    setOpenMenu(null);
  }, [clearPreviewCanvas]);

  const toggleToolbarMenu = useCallback((menu: ToolbarMenu) => {
    setOcrMenuOpen(false);
    setOpenMenu((current) => current === menu ? null : menu);
  }, []);

  const toolButtons: Array<{
    key: Tool;
    label: string;
    icon: ComponentType<{ size?: number }>;
  }> = [
    { key: 'draw', label: t('image_editor.tools.draw', 'Draw'), icon: IconPencil },
    { key: 'eraser', label: t('image_editor.tools.eraser', 'Eraser'), icon: IconEraser },
    { key: 'hand', label: t('image_editor.tools.hand', 'Pan'), icon: Hand },
    { key: 'line', label: t('image_editor.tools.line', 'Line'), icon: Slash },
    { key: 'rect', label: t('image_editor.tools.rectangle', 'Rectangle'), icon: SquareShapeIcon },
    { key: 'ellipse', label: t('image_editor.tools.ellipse', 'Ellipse'), icon: Circle },
    { key: 'arrow', label: t('image_editor.tools.arrow', 'Arrow'), icon: IconMoveRight },
    { key: 'text', label: t('image_editor.tools.text', 'Text'), icon: IconType },
    { key: 'crop', label: t('image_editor.tools.crop', 'Crop'), icon: IconCrop },
    { key: 'blur', label: t('image_editor.tools.blur', 'Blur'), icon: IconSquare },
  ];
  const activeToolLabel = toolButtons.find(({ key }) => key === tool)?.label ?? t('actions.edit', 'Edit');
  const annotateMenuLabel = ANNOTATION_TOOL_KEYS.includes(tool)
    ? activeToolLabel
    : t('image_editor.groups.annotate', 'Annotate');
  const shapeMenuLabel = (SHAPE_TOOL_KEYS as Tool[]).includes(tool)
    ? activeToolLabel
    : t('image_editor.groups.shapes', 'Shapes');
  const styleSwatchStyle = { '--img-editor-swatch': color } as CSSProperties;

  const canvasCursorClass = isPanning
    ? ' cn-img-editor__canvas--grabbing'
    : effectiveTool === 'hand'
      ? ' cn-img-editor__canvas--grab'
      : effectiveTool === 'text'
        ? ' cn-img-editor__canvas--text'
        : ' cn-img-editor__canvas--crosshair';

  return (
    <div className="cn-img-editor">
      <div className="cn-img-editor__toolbar">
        <div ref={toolbarMenuRef} className="cn-img-editor__toolbar-groups">
          <div className="cn-img-editor__menu">
            <button
              className={`cn-img-editor__menu-trigger${openMenu === 'annotate' ? ' cn-img-editor__menu-trigger--active' : ''}`}
              onClick={() => toggleToolbarMenu('annotate')}
              title={t('image_editor.groups.annotate', 'Annotate')}
              type="button"
            >
              <span className="cn-img-editor__menu-trigger-label">{annotateMenuLabel}</span>
              <span className="cn-img-editor__menu-caret">+</span>
            </button>
            {openMenu === 'annotate' && (
              <div className="cn-img-editor__menu-panel cn-img-editor__menu-panel--tools">
                <div className="cn-img-editor__menu-grid">
                  {toolButtons
                    .filter(({ key }) => ANNOTATION_TOOL_KEYS.includes(key))
                    .map(({ key, label, icon: Icon }) => (
                      <button
                        key={key}
                        className={`cn-img-editor__tool-btn${tool === key ? ' cn-img-editor__tool-btn--active' : ''}`}
                        onClick={() => handleSelectTool(key)}
                        title={label}
                        type="button"
                      >
                        <Icon size={14} />
                      </button>
                    ))}
                </div>
              </div>
            )}
          </div>

          <div className="cn-img-editor__menu">
            <button
              className={`cn-img-editor__menu-trigger${openMenu === 'shapes' ? ' cn-img-editor__menu-trigger--active' : ''}`}
              onClick={() => toggleToolbarMenu('shapes')}
              title={t('image_editor.groups.shapes', 'Shapes')}
              type="button"
            >
              <span className="cn-img-editor__menu-trigger-label">{shapeMenuLabel}</span>
              <span className="cn-img-editor__menu-caret">+</span>
            </button>
            {openMenu === 'shapes' && (
              <div className="cn-img-editor__menu-panel cn-img-editor__menu-panel--tools">
                <div className="cn-img-editor__menu-grid">
                  {toolButtons
                    .filter(({ key }) => (SHAPE_TOOL_KEYS as Tool[]).includes(key))
                    .map(({ key, label, icon: Icon }) => (
                      <button
                        key={key}
                        className={`cn-img-editor__tool-btn${tool === key ? ' cn-img-editor__tool-btn--active' : ''}`}
                        onClick={() => handleSelectTool(key)}
                        title={label}
                        type="button"
                      >
                        <Icon size={14} />
                      </button>
                    ))}
                </div>
              </div>
            )}
          </div>

          <div className="cn-img-editor__menu">
            <button
              className={`cn-img-editor__menu-trigger${openMenu === 'style' ? ' cn-img-editor__menu-trigger--active' : ''}`}
              onClick={() => toggleToolbarMenu('style')}
              title={t('image_editor.groups.style', 'Style')}
              type="button"
            >
              <span className="cn-img-editor__menu-swatch" style={styleSwatchStyle} />
              <span className="cn-img-editor__menu-trigger-label">{t('image_editor.groups.style', 'Style')}</span>
              <span className="cn-img-editor__menu-meta">{tool === 'text' ? `${fontSize}px` : `${brushSize}px`}</span>
            </button>
            {openMenu === 'style' && (
              <div className="cn-img-editor__menu-panel cn-img-editor__menu-panel--style">
                <label className="cn-img-editor__menu-field">
                  <span>{t('labels.color', 'Color')}</span>
                  <input
                    className="cn-img-editor__color-input"
                    type="color"
                    value={color}
                    onChange={(event) => setColor(event.target.value)}
                    title={t('labels.color', 'Color')}
                  />
                </label>
                <label className="cn-img-editor__menu-field">
                  <span>{t('labels.size', 'Size')}</span>
                  <div className="cn-img-editor__menu-slider">
                    <input
                      className="cn-img-editor__size-input"
                      type="range"
                      min={1}
                      max={40}
                      value={brushSize}
                      onChange={(event) => setBrushSize(Number(event.target.value))}
                      title={t('labels.size', 'Size')}
                    />
                    <span className="cn-img-editor__size-label">{brushSize}px</span>
                  </div>
                </label>
                {tool === 'text' && (
                  <label className="cn-img-editor__menu-field">
                    <span>{t('labels.font_size', 'Font size')}</span>
                    <div className="cn-img-editor__menu-slider">
                      <input
                        className="cn-img-editor__size-input"
                        type="range"
                        min={12}
                        max={72}
                        value={fontSize}
                        onChange={(event) => setFontSize(Number(event.target.value))}
                        title={t('labels.font_size', 'Font size')}
                      />
                      <span className="cn-img-editor__size-label">{fontSize}px</span>
                    </div>
                  </label>
                )}
              </div>
            )}
          </div>

          <div className="cn-img-editor__menu">
            <button
              className={`cn-img-editor__menu-trigger${openMenu === 'view' ? ' cn-img-editor__menu-trigger--active' : ''}`}
              onClick={() => toggleToolbarMenu('view')}
              title={t('image_editor.groups.view', 'View')}
              type="button"
            >
              <span className="cn-img-editor__menu-trigger-label">{t('image_editor.groups.view', 'View')}</span>
              <span className="cn-img-editor__menu-meta">{Math.round(zoom * 100)}%</span>
            </button>
            {openMenu === 'view' && (
              <div className="cn-img-editor__menu-panel cn-img-editor__menu-panel--view">
                <div className="cn-img-editor__menu-actions">
                  <button className="cn-img-editor__tool-btn" onClick={() => { undo(); setOpenMenu(null); }} title={t('actions.undo', 'Undo')} type="button">
                    <IconUndo size={14} />
                  </button>
                  <button className="cn-img-editor__tool-btn" onClick={() => { redo(); setOpenMenu(null); }} title={t('actions.redo', 'Redo')} type="button">
                    <IconRedo size={14} />
                  </button>
                  <button className="cn-img-editor__tool-btn" onClick={() => { changeZoom('out'); setOpenMenu(null); }} title={t('image_editor.controls.zoom_out', 'Zoom out')} type="button">
                    <IconZoomOut size={14} />
                  </button>
                  <button className="cn-img-editor__tool-btn" onClick={() => { changeZoom('in'); setOpenMenu(null); }} title={t('image_editor.controls.zoom_in', 'Zoom in')} type="button">
                    <IconZoomIn size={14} />
                  </button>
                </div>
                <div className="cn-img-editor__menu-actions">
                  <button className="cn-img-editor__text-btn" onClick={() => { resetZoom(); setOpenMenu(null); }} title={t('image_editor.controls.actual_size', 'Actual size')} type="button">
                    100%
                  </button>
                  <button
                    className={`cn-img-editor__text-btn${fitMode ? ' cn-img-editor__text-btn--active' : ''}`}
                    onClick={() => { applyFitZoom(); setOpenMenu(null); }}
                    title={t('image_editor.controls.fit', 'Fit')}
                    type="button"
                  >
                    {t('image_editor.controls.fit', 'Fit')}
                  </button>
                </div>
                <button className="cn-img-editor__text-btn cn-img-editor__menu-reset" onClick={() => { resetImage(); setOpenMenu(null); }} title={t('actions.reset', 'Reset')} type="button">
                  <IconRotate size={14} />
                  <span>{t('actions.reset', 'Reset')}</span>
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="cn-img-editor__toolbar-meta">
          <span className="cn-img-editor__zoom-label">{Math.round(zoom * 100)}%</span>

        {onOcr && (
          <div ref={ocrMenuRef} className="cn-img-editor__ocr-wrap">
            <button
              className="cn-img-editor__tool-btn"
              onClick={() => {
                setOpenMenu(null);
                setOcrMenuOpen((open) => !open);
              }}
              title={t('tooltips.ocr', 'OCR')}
              type="button"
            >
              <IconEye size={14} />
            </button>
            {ocrMenuOpen && (
              <div className="cn-img-editor__ocr-menu">
                <button
                  className="cn-img-editor__ocr-menu-item"
                  onClick={() => {
                    setOcrMenuOpen(false);
                    onOcr('windows');
                  }}
                >
                  {t('image_editor.ocr.windows', 'Windows OCR')}
                </button>
                {hasAiOcr && (
                  <button
                    className="cn-img-editor__ocr-menu-item"
                    onClick={() => {
                      setOcrMenuOpen(false);
                      onOcr('ai');
                    }}
                  >
                    {t('image_editor.ocr.ai', 'AI OCR')}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        <button
          className={`cn-img-editor__tool-btn${
            saveStatus === 'saved'
              ? ' cn-img-editor__tool-btn--saved'
              : saveStatus === 'error'
                ? ' cn-img-editor__tool-btn--error'
                : ''
          }`}
          onClick={() => { void saveImage(); }}
          title={t('actions.save', 'Save')}
          type="button"
        >
          <IconSave size={14} />
          <span className="cn-img-editor__save-label">
            {saveStatus === 'saved'
              ? t('image_editor.save_success', 'SAVED')
              : saveStatus === 'error'
                ? t('image_editor.save_error', 'SAVE FAILED')
                : t('actions.save', 'SAVE')}
          </span>
        </button>
        </div>
      </div>

      <div className="cn-img-editor__workspace">
        <div className={`cn-img-editor__canvas-wrap${isPanning ? ' cn-img-editor__canvas-wrap--panning' : ''}`} ref={wrapRef}>
          <div
            className="cn-img-editor__stage"
            style={{ width: `${displayedWidth}px`, height: `${displayedHeight}px` }}
          >
            <canvas
              ref={canvasRef}
              className={`cn-img-editor__canvas${canvasCursorClass}`}
              style={{ width: `${displayedWidth}px`, height: `${displayedHeight}px` }}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleCanvasMouseLeave}
            />
            <canvas
              ref={previewCanvasRef}
              className="cn-img-editor__preview-canvas"
              width={canvasSize.width}
              height={canvasSize.height}
              style={{ width: `${displayedWidth}px`, height: `${displayedHeight}px` }}
              aria-hidden="true"
            />

            {cropRect && cropRect.w > 0 && cropRect.h > 0 && (
              <>
                <div className="cn-img-editor__crop-overlay" style={getCropOverlayStyle()} />
                <div className="cn-img-editor__crop-actions" style={getCropActionsStyle()}>
                  <button className="cn-img-editor__crop-btn" onClick={applyCrop}>
                    {t('actions.apply', 'APPLY')}
                  </button>
                  <button
                    className="cn-img-editor__crop-btn"
                    onClick={() => {
                      setCropRect(null);
                      cropStartRef.current = null;
                    }}
                  >
                    {t('actions.cancel', 'CANCEL')}
                  </button>
                </div>
              </>
            )}

            {textPos && textPreviewMetrics && (
              <>
                <button
                  className="cn-img-editor__text-drag-handle"
                  style={getTextDragHandleStyle()}
                  onMouseDown={startTextDrag}
                  title={t('image_editor.tools.hand', 'Pan')}
                >
                  <Hand size={10} />
                </button>
                <div className="cn-img-editor__text-preview" style={getTextPreviewStyle()}>
                  <div className="cn-img-editor__text-preview-frame" />
                  <span>{textDraft || t('actions.type_here', 'type...')}</span>
                </div>
                <div className="cn-img-editor__text-preview-baseline" style={getTextBaselineStyle()} />
                <input
                  ref={textInputRef}
                  className="cn-img-editor__text-input"
                  style={getTextInputStyle()}
                  value={textDraft}
                  onChange={(event) => setTextDraft(event.target.value)}
                  onBlur={() => applyText(textDraft)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      applyText(textDraft);
                    }
                    if (event.key === 'Escape') {
                      event.preventDefault();
                      setTextPos(null);
                      setTextDraft('');
                    }
                  }}
                  placeholder={t('actions.type_here', 'type...')}
                />
              </>
            )}

            {canShowLoupe && currentCanvasPoint && (
              <div className="cn-img-editor__loupe" style={getLoupeStyle()}>
                <canvas
                  ref={loupeCanvasRef}
                  className="cn-img-editor__loupe-canvas"
                  width={LOUPE_SIZE}
                  height={LOUPE_SIZE}
                />
                <div className="cn-img-editor__loupe-meta">
                  {Math.round(currentCanvasPoint.x)}, {Math.round(currentCanvasPoint.y)}
                </div>
              </div>
            )}
          </div>
        </div>

        {showNavigator && navigatorWidth > 0 && navigatorHeight > 0 && (
          <div className={`cn-img-editor__navigator${navigatorDragging ? ' cn-img-editor__navigator--dragging' : ''}`}>
            <div className="cn-img-editor__navigator-surface" onMouseDown={handleNavigatorMouseDown}>
              <canvas
                ref={navigatorCanvasRef}
                className="cn-img-editor__navigator-canvas"
                width={navigatorWidth}
                height={navigatorHeight}
                aria-hidden="true"
              />
              <div className="cn-img-editor__navigator-viewport" style={getNavigatorViewportStyle()} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
