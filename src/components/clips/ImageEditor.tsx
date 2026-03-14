import { useState, useRef, useEffect, useCallback } from 'react';
import { X, Pen, Type, RotateCw, Eraser, Download, Check, Move } from 'lucide-react';
import { useClipStore } from '../../store/clipStore';
import { useI18n } from '../../i18n';
import './ImageEditor.css';

type Tool = 'draw' | 'text' | 'blur' | 'crop' | 'none';
type DrawPoint = { x: number; y: number };

interface TextOverlay {
    id: string;
    x: number;
    y: number;
    text: string;
    fontSize: number;
    color: string;
    committed: boolean;
}

interface ImageEditorProps {
    clipId: string;
    base64: string;
    onClose: () => void;
}

export function ImageEditor({ clipId, base64, onClose }: ImageEditorProps) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const overlayRef = useRef<HTMLCanvasElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const wrapRef = useRef<HTMLDivElement>(null);
    const { updateClipContent } = useClipStore();
    const { t } = useI18n();

    const [tool, setTool] = useState<Tool>('none');
    const [drawColor, setDrawColor] = useState('#ff4444');
    const [drawWidth, setDrawWidth] = useState(3);
    const [fontSize, setFontSize] = useState(24);
    const [isDrawing, setIsDrawing] = useState(false);
    const [rotation, setRotation] = useState(0);
    const [saving, setSaving] = useState(false);
    const [history, setHistory] = useState<ImageData[]>([]);
    const imgRef = useRef<HTMLImageElement | null>(null);

    // Text overlays
    const [textOverlays, setTextOverlays] = useState<TextOverlay[]>([]);
    const [activeTextId, setActiveTextId] = useState<string | null>(null);
    const [dragging, setDragging] = useState<{ id: string; offsetX: number; offsetY: number } | null>(null);

    // Load image
    useEffect(() => {
        const img = new Image();
        const src = base64.startsWith('data:') ? base64 : `data:image/png;base64,${base64}`;
        img.onload = () => {
            imgRef.current = img;
            drawImage(img);
        };
        img.src = src;
    }, [base64]);

    const drawImage = useCallback((img: HTMLImageElement, rot: number = rotation) => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const isRotated = rot % 180 !== 0;
        canvas.width = isRotated ? img.height : img.width;
        canvas.height = isRotated ? img.width : img.height;

        // Also resize overlay
        const overlay = overlayRef.current;
        if (overlay) {
            overlay.width = canvas.width;
            overlay.height = canvas.height;
        }

        ctx.save();
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate((rot * Math.PI) / 180);
        ctx.drawImage(img, -img.width / 2, -img.height / 2);
        ctx.restore();

        // Save to history
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        setHistory(h => [...h, imageData]);
    }, [rotation]);

    const handleRotate = () => {
        const newRot = (rotation + 90) % 360;
        setRotation(newRot);
        if (imgRef.current) {
            const canvas = canvasRef.current;
            if (!canvas) return;

            const tempCanvas = document.createElement('canvas');
            tempCanvas.width = canvas.width;
            tempCanvas.height = canvas.height;
            const tempCtx = tempCanvas.getContext('2d')!;
            tempCtx.drawImage(canvas, 0, 0);

            canvas.width = tempCanvas.height;
            canvas.height = tempCanvas.width;

            const overlay = overlayRef.current;
            if (overlay) {
                overlay.width = canvas.width;
                overlay.height = canvas.height;
            }

            const ctx = canvas.getContext('2d')!;
            ctx.save();
            ctx.translate(canvas.width / 2, canvas.height / 2);
            ctx.rotate(Math.PI / 2);
            ctx.drawImage(tempCanvas, -tempCanvas.width / 2, -tempCanvas.height / 2);
            ctx.restore();
        }
    };

    const getCanvasPos = (e: React.MouseEvent): DrawPoint => {
        const canvas = canvasRef.current!;
        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;
        return {
            x: (e.clientX - rect.left) * scaleX,
            y: (e.clientY - rect.top) * scaleY,
        };
    };

    // Commit all text overlays to canvas
    const commitTextOverlays = useCallback(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        textOverlays.forEach(ov => {
            if (ov.text.trim()) {
                ctx.font = `${ov.fontSize}px sans-serif`;
                ctx.fillStyle = ov.color;
                ctx.textBaseline = 'top';
                // Draw multiline
                const lines = ov.text.split('\n');
                lines.forEach((line, i) => {
                    ctx.fillText(line, ov.x, ov.y + i * (ov.fontSize * 1.2));
                });
            }
        });

        setTextOverlays([]);
        setActiveTextId(null);
    }, [textOverlays]);

    const handleMouseDown = (e: React.MouseEvent) => {
        if (tool === 'none') return;
        const pos = getCanvasPos(e);
        const ctx = canvasRef.current?.getContext('2d');
        if (!ctx) return;

        if (tool === 'text') {
            // Commit any existing text overlays first, then add new
            if (textOverlays.length > 0) {
                commitTextOverlays();
            }
            const id = Date.now().toString();
            const newOverlay: TextOverlay = {
                id,
                x: pos.x,
                y: pos.y,
                text: '',
                fontSize,
                color: drawColor,
                committed: false,
            };
            setTextOverlays([newOverlay]);
            setActiveTextId(id);
            return;
        }

        setIsDrawing(true);

        if (tool === 'draw') {
            ctx.beginPath();
            ctx.moveTo(pos.x, pos.y);
            ctx.strokeStyle = drawColor;
            ctx.lineWidth = drawWidth;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
        } else if (tool === 'blur') {
            applyBlur(pos, 20);
        }
    };

    const handleMouseMove = (e: React.MouseEvent) => {
        if (!isDrawing) return;
        const pos = getCanvasPos(e);
        const ctx = canvasRef.current?.getContext('2d');
        if (!ctx) return;

        if (tool === 'draw') {
            ctx.lineTo(pos.x, pos.y);
            ctx.stroke();
        } else if (tool === 'blur') {
            applyBlur(pos, 20);
        }
    };

    const handleMouseUp = () => {
        if (isDrawing && tool === 'draw') {
            const ctx = canvasRef.current?.getContext('2d');
            if (ctx) ctx.closePath();
        }
        setIsDrawing(false);
    };

    const applyBlur = (pos: DrawPoint, radius: number) => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const x = Math.max(0, pos.x - radius);
        const y = Math.max(0, pos.y - radius);
        const w = Math.min(radius * 2, canvas.width - x);
        const h = Math.min(radius * 2, canvas.height - y);

        const pixelSize = 8;
        const imageData = ctx.getImageData(x, y, w, h);
        const data = imageData.data;

        for (let py = 0; py < h; py += pixelSize) {
            for (let px = 0; px < w; px += pixelSize) {
                const i = (py * w + px) * 4;
                const r = data[i], g = data[i + 1], b = data[i + 2];
                for (let dy = 0; dy < pixelSize && py + dy < h; dy++) {
                    for (let dx = 0; dx < pixelSize && px + dx < w; dx++) {
                        const j = ((py + dy) * w + (px + dx)) * 4;
                        data[j] = r;
                        data[j + 1] = g;
                        data[j + 2] = b;
                    }
                }
            }
        }
        ctx.putImageData(imageData, x, y);
    };

    const handleUndo = () => {
        if (history.length > 1) {
            const ctx = canvasRef.current?.getContext('2d');
            if (!ctx) return;
            const prev = history[history.length - 2];
            ctx.putImageData(prev, 0, 0);
            setHistory(h => h.slice(0, -1));
        }
    };

    const handleSave = async () => {
        if (!canvasRef.current) return;
        // Commit text overlays before saving
        if (textOverlays.length > 0) {
            commitTextOverlays();
            // Wait for next frame so overlays are committed
            await new Promise(r => setTimeout(r, 50));
        }
        setSaving(true);
        try {
            const dataUrl = canvasRef.current.toDataURL('image/png');
            const b64 = dataUrl.replace(/^data:image\/png;base64,/, '');
            await updateClipContent(clipId, b64);
            onClose();
        } catch (e) {
            console.error('Save failed:', e);
        } finally {
            setSaving(false);
        }
    };

    const handleDownload = () => {
        // Commit text overlays before download
        if (textOverlays.length > 0) {
            commitTextOverlays();
        }
        setTimeout(() => {
            if (!canvasRef.current) return;
            const link = document.createElement('a');
            link.download = 'clipnova-edited.png';
            link.href = canvasRef.current.toDataURL('image/png');
            link.click();
        }, 50);
    };

    // Handle text overlay dragging
    const handleOverlayMouseDown = (e: React.MouseEvent, ovId: string) => {
        e.stopPropagation();
        const canvas = canvasRef.current;
        if (!canvas) return;
        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;
        const ov = textOverlays.find(o => o.id === ovId);
        if (!ov) return;

        const canvasX = (e.clientX - rect.left) * scaleX;
        const canvasY = (e.clientY - rect.top) * scaleY;

        setDragging({
            id: ovId,
            offsetX: canvasX - ov.x,
            offsetY: canvasY - ov.y,
        });
        setActiveTextId(ovId);
    };

    const handleWrapMouseMove = (e: React.MouseEvent) => {
        if (!dragging) return;
        const canvas = canvasRef.current;
        if (!canvas) return;
        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;

        const canvasX = (e.clientX - rect.left) * scaleX;
        const canvasY = (e.clientY - rect.top) * scaleY;

        setTextOverlays(prev => prev.map(ov =>
            ov.id === dragging.id
                ? { ...ov, x: canvasX - dragging.offsetX, y: canvasY - dragging.offsetY }
                : ov
        ));
    };

    const handleWrapMouseUp = () => {
        setDragging(null);
    };

    // Convert canvas coords to screen coords for text overlay positioning
    const canvasToScreen = (cx: number, cy: number) => {
        const canvas = canvasRef.current;
        if (!canvas) return { left: 0, top: 0 };
        const rect = canvas.getBoundingClientRect();
        const scaleX = rect.width / canvas.width;
        const scaleY = rect.height / canvas.height;
        return {
            left: cx * scaleX,
            top: cy * scaleY,
        };
    };

    const getScreenFontSize = (fs: number) => {
        const canvas = canvasRef.current;
        if (!canvas) return fs;
        const rect = canvas.getBoundingClientRect();
        return fs * (rect.height / canvas.height);
    };

    // Handle tool change — commit text overlays when switching away from text tool
    const handleToolChange = (newTool: Tool) => {
        if (tool === 'text' && newTool !== 'text' && textOverlays.length > 0) {
            commitTextOverlays();
        }
        setTool(tool === newTool ? 'none' : newTool);
    };

    const toolDefs: { id: Tool; icon: React.ReactNode; label: string }[] = [
        { id: 'draw', icon: <Pen size={16} />, label: t('imageEditor.draw') },
        { id: 'text', icon: <Type size={16} />, label: t('imageEditor.text') },
        { id: 'blur', icon: <Eraser size={16} />, label: t('imageEditor.blur') },
    ];

    const colors = ['#ff4444', '#ff9800', '#ffeb3b', '#4caf50', '#2196f3', '#9c27b0', '#ffffff', '#000000'];

    return (
        <div className="img-editor-overlay" onClick={onClose}>
            <div className="img-editor" onClick={e => e.stopPropagation()}>
                {/* Toolbar */}
                <div className="img-editor__toolbar">
                    <div className="img-editor__tools">
                        {toolDefs.map(td => (
                            <button
                                key={td.id}
                                className={`img-editor__tool-btn ${tool === td.id ? 'img-editor__tool-btn--active' : ''}`}
                                onClick={() => handleToolChange(td.id)}
                                title={td.label}
                            >
                                {td.icon}
                                <span>{td.label}</span>
                            </button>
                        ))}

                        <div className="img-editor__sep" />

                        <button className="img-editor__tool-btn" onClick={handleRotate} title={t('imageEditor.rotate')}>
                            <RotateCw size={16} />
                            <span>{t('imageEditor.rotate')}</span>
                        </button>

                        <button className="img-editor__tool-btn" onClick={handleUndo} title={t('imageEditor.undo')} disabled={history.length <= 1}>
                            ↩ <span>{t('imageEditor.undo')}</span>
                        </button>
                    </div>

                    {(tool === 'draw' || tool === 'text' || tool === 'blur') && (
                        <div className="img-editor__options">
                            {(tool === 'draw' || tool === 'text') && (
                                <div className="img-editor__colors">
                                    {colors.map(c => (
                                        <button
                                            key={c}
                                            className={`img-editor__color ${drawColor === c ? 'img-editor__color--active' : ''}`}
                                            style={{ background: c }}
                                            onClick={() => setDrawColor(c)}
                                        />
                                    ))}
                                </div>
                            )}
                            {tool === 'text' ? (
                                <div className="img-editor__size">
                                    <span>{t('imageEditor.fontSize')}</span>
                                    <input
                                        type="range"
                                        min="12"
                                        max="120"
                                        value={fontSize}
                                        onChange={e => setFontSize(Number(e.target.value))}
                                    />
                                    <span className="img-editor__size-val">{fontSize}px</span>
                                </div>
                            ) : (
                                <div className="img-editor__size">
                                    <span>{t('imageEditor.size')}</span>
                                    <input
                                        type="range"
                                        min="1"
                                        max="10"
                                        value={drawWidth}
                                        onChange={e => setDrawWidth(Number(e.target.value))}
                                    />
                                </div>
                            )}
                        </div>
                    )}

                    <div className="img-editor__actions">
                        <button className="img-editor__action-btn" onClick={handleDownload} title={t('imageEditor.download')}>
                            <Download size={16} />
                        </button>
                        <button className="img-editor__action-btn img-editor__action-btn--save" onClick={handleSave} disabled={saving}>
                            <Check size={16} /> {saving ? t('clipDetail.saving') : t('actions.save')}
                        </button>
                        <button className="img-editor__action-btn" onClick={onClose}>
                            <X size={16} />
                        </button>
                    </div>
                </div>

                {/* Canvas */}
                <div
                    className="img-editor__canvas-wrap"
                    ref={wrapRef}
                    onMouseMove={handleWrapMouseMove}
                    onMouseUp={handleWrapMouseUp}
                >
                    <div className="img-editor__canvas-container" ref={containerRef}>
                        <canvas
                            ref={canvasRef}
                            className="img-editor__canvas"
                            onMouseDown={handleMouseDown}
                            onMouseMove={handleMouseMove}
                            onMouseUp={handleMouseUp}
                            onMouseLeave={handleMouseUp}
                            style={{ cursor: tool === 'text' ? 'text' : tool !== 'none' ? 'crosshair' : 'default' }}
                        />
                        <canvas ref={overlayRef} className="img-editor__overlay" />

                        {/* Text overlays rendered on top of canvas */}
                        {textOverlays.map(ov => {
                            const screenPos = canvasToScreen(ov.x, ov.y);
                            const screenFs = getScreenFontSize(ov.fontSize);
                            return (
                                <div
                                    key={ov.id}
                                    className={`img-editor__text-overlay ${activeTextId === ov.id ? 'img-editor__text-overlay--active' : ''}`}
                                    style={{
                                        left: screenPos.left,
                                        top: screenPos.top,
                                        fontSize: screenFs,
                                        color: ov.color,
                                    }}
                                >
                                    <div
                                        className="img-editor__text-drag"
                                        onMouseDown={e => handleOverlayMouseDown(e, ov.id)}
                                        title={t('imageEditor.dragToMove')}
                                    >
                                        <Move size={12} />
                                    </div>
                                    <textarea
                                        className="img-editor__text-input"
                                        value={ov.text}
                                        onChange={e => {
                                            const val = e.target.value;
                                            setTextOverlays(prev => prev.map(o =>
                                                o.id === ov.id ? { ...o, text: val } : o
                                            ));
                                        }}
                                        onFocus={() => setActiveTextId(ov.id)}
                                        onKeyDown={e => {
                                            if (e.key === 'Escape') {
                                                commitTextOverlays();
                                            }
                                        }}
                                        autoFocus
                                        placeholder={t('imageEditor.typePlaceholder')}
                                        style={{
                                            color: ov.color,
                                            fontSize: screenFs,
                                            minWidth: Math.max(120, screenFs * 6),
                                            minHeight: screenFs * 1.5,
                                        }}
                                        rows={1}
                                    />
                                    <button
                                        className="img-editor__text-commit"
                                        onClick={() => commitTextOverlays()}
                                        title={t('imageEditor.commitText')}
                                    >
                                        <Check size={14} />
                                    </button>
                                </div>
                            );
                        })}
                    </div>

                    {tool === 'text' && textOverlays.length === 0 && (
                        <div className="img-editor__text-hint">
                            {t('imageEditor.clickToAddText')}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
