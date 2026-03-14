import { useState, useRef, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { Image, Crop, Square, Circle, Type, Minus, Undo2, Download, Trash2, Pipette, Pencil, Blend, Columns, ScanText } from 'lucide-react';
import { useI18n } from '../i18n';
import * as api from '../lib/tauri';
import './ImageToolsView.css';

type Tool = 'crop' | 'rect' | 'circle' | 'arrow' | 'text' | 'draw' | 'pick' | 'blur';

interface Annotation {
    type: 'rect' | 'circle' | 'arrow' | 'text' | 'draw';
    x: number; y: number; w: number; h: number;
    color: string;
    text?: string;
    points?: { x: number; y: number }[];
}

export function ImageToolsView() {
    const { t } = useI18n();
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const fileRef = useRef<HTMLInputElement>(null);
    const [img, setImg] = useState<HTMLImageElement | null>(null);
    const [tool, setTool] = useState<Tool>('crop');
    const [color, setColor] = useState('#FF3300');
    const [annotations, setAnnotations] = useState<Annotation[]>([]);
    const [drawing, setDrawing] = useState(false);
    const [start, setStart] = useState({ x: 0, y: 0 });
    const [current, setCurrent] = useState({ x: 0, y: 0 });
    const [drawPoints, setDrawPoints] = useState<{ x: number; y: number }[]>([]);
    const [cropRect, setCropRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
    const [textInput, setTextInput] = useState('');
    const [showTextInput, setShowTextInput] = useState(false);
    const [textPos, setTextPos] = useState({ x: 0, y: 0 });

    // Load image from file or clipboard
    const loadImage = useCallback((src: string) => {
        const image = new window.Image();
        image.onload = () => {
            setImg(image);
            setAnnotations([]);
            setCropRect(null);
        };
        image.src = src;
    }, []);

    const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => loadImage(reader.result as string);
        reader.readAsDataURL(file);
    };

    const handlePaste = useCallback(async () => {
        try {
            const items = await navigator.clipboard.read();
            for (const item of items) {
                for (const type of item.types) {
                    if (type.startsWith('image/')) {
                        const blob = await item.getType(type);
                        const url = URL.createObjectURL(blob);
                        loadImage(url);
                        return;
                    }
                }
            }
        } catch { /* */ }
    }, [loadImage]);

    // Render canvas
    const render = useCallback(() => {
        const canvas = canvasRef.current;
        if (!canvas || !img) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        ctx.drawImage(img, 0, 0);

        // Draw annotations
        for (const ann of annotations) {
            ctx.strokeStyle = ann.color;
            ctx.fillStyle = ann.color;
            ctx.lineWidth = 3;

            if (ann.type === 'rect') {
                ctx.strokeRect(ann.x, ann.y, ann.w, ann.h);
            } else if (ann.type === 'circle') {
                ctx.beginPath();
                const rx = Math.abs(ann.w) / 2, ry = Math.abs(ann.h) / 2;
                ctx.ellipse(ann.x + ann.w / 2, ann.y + ann.h / 2, rx, ry, 0, 0, Math.PI * 2);
                ctx.stroke();
            } else if (ann.type === 'arrow') {
                ctx.beginPath();
                ctx.moveTo(ann.x, ann.y);
                ctx.lineTo(ann.x + ann.w, ann.y + ann.h);
                ctx.stroke();
                // Arrowhead
                const angle = Math.atan2(ann.h, ann.w);
                const len = 15;
                ctx.beginPath();
                ctx.moveTo(ann.x + ann.w, ann.y + ann.h);
                ctx.lineTo(ann.x + ann.w - len * Math.cos(angle - 0.4), ann.y + ann.h - len * Math.sin(angle - 0.4));
                ctx.moveTo(ann.x + ann.w, ann.y + ann.h);
                ctx.lineTo(ann.x + ann.w - len * Math.cos(angle + 0.4), ann.y + ann.h - len * Math.sin(angle + 0.4));
                ctx.stroke();
            } else if (ann.type === 'text' && ann.text) {
                ctx.font = 'bold 24px sans-serif';
                ctx.fillText(ann.text, ann.x, ann.y);
            } else if (ann.type === 'draw' && ann.points && ann.points.length > 1) {
                ctx.beginPath();
                ctx.moveTo(ann.points[0].x, ann.points[0].y);
                for (let i = 1; i < ann.points.length; i++) {
                    ctx.lineTo(ann.points[i].x, ann.points[i].y);
                }
                ctx.stroke();
            }
        }

        // Draw current crop overlay
        if (drawing && tool === 'crop') {
            const cx = Math.min(start.x, current.x);
            const cy = Math.min(start.y, current.y);
            const cw = Math.abs(current.x - start.x);
            const ch = Math.abs(current.y - start.y);
            ctx.fillStyle = 'rgba(0,0,0,0.4)';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.clearRect(cx, cy, cw, ch);
            ctx.drawImage(img, cx, cy, cw, ch, cx, cy, cw, ch);
            // Re-draw annotations in crop area
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 1;
            ctx.setLineDash([4, 4]);
            ctx.strokeRect(cx, cy, cw, ch);
            ctx.setLineDash([]);
        }

        // Draw live shape preview
        if (drawing && tool !== 'crop' && tool !== 'draw' && tool !== 'text' && tool !== 'pick') {
            ctx.strokeStyle = color;
            ctx.lineWidth = 3;
            const w = current.x - start.x, h = current.y - start.y;
            if (tool === 'rect') {
                ctx.strokeRect(start.x, start.y, w, h);
            } else if (tool === 'circle') {
                ctx.beginPath();
                ctx.ellipse(start.x + w / 2, start.y + h / 2, Math.abs(w) / 2, Math.abs(h) / 2, 0, 0, Math.PI * 2);
                ctx.stroke();
            } else if (tool === 'arrow') {
                ctx.beginPath();
                ctx.moveTo(start.x, start.y);
                ctx.lineTo(current.x, current.y);
                ctx.stroke();
            }
        }

        // Draw live freehand
        if (drawing && tool === 'draw' && drawPoints.length > 1) {
            ctx.strokeStyle = color;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(drawPoints[0].x, drawPoints[0].y);
            for (let i = 1; i < drawPoints.length; i++) {
                ctx.lineTo(drawPoints[i].x, drawPoints[i].y);
            }
            ctx.stroke();
        }
    }, [img, annotations, drawing, start, current, tool, color, drawPoints]);

    useEffect(() => { render(); }, [render]);

    // Mouse coords relative to canvas (scaled)
    const getPos = (e: React.MouseEvent) => {
        const canvas = canvasRef.current;
        if (!canvas) return { x: 0, y: 0 };
        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;
        return { x: (e.clientX - rect.left) * scaleX, y: (e.clientY - rect.top) * scaleY };
    };

    const handleMouseDown = (e: React.MouseEvent) => {
        if (!img) return;
        const pos = getPos(e);
        if (tool === 'text') {
            setTextPos(pos);
            setShowTextInput(true);
            return;
        }
        if (tool === 'pick') {
            const canvas = canvasRef.current;
            if (!canvas) return;
            const ctx = canvas.getContext('2d');
            if (!ctx) return;
            const pixel = ctx.getImageData(pos.x, pos.y, 1, 1).data;
            setColor(`#${pixel[0].toString(16).padStart(2, '0')}${pixel[1].toString(16).padStart(2, '0')}${pixel[2].toString(16).padStart(2, '0')}`);
            return;
        }
        setDrawing(true);
        setStart(pos);
        setCurrent(pos);
        if (tool === 'draw') setDrawPoints([pos]);
    };

    const handleMouseMove = (e: React.MouseEvent) => {
        if (!drawing) return;
        const pos = getPos(e);
        setCurrent(pos);
        if (tool === 'draw') setDrawPoints(prev => [...prev, pos]);
    };

    const handleMouseUp = () => {
        if (!drawing) return;
        setDrawing(false);
        const w = current.x - start.x, h = current.y - start.y;

        if (tool === 'crop') {
            setCropRect({ x: Math.min(start.x, current.x), y: Math.min(start.y, current.y), w: Math.abs(w), h: Math.abs(h) });
        } else if (tool === 'draw') {
            if (drawPoints.length > 1) {
                setAnnotations(prev => [...prev, { type: 'draw', x: 0, y: 0, w: 0, h: 0, color, points: [...drawPoints] }]);
            }
            setDrawPoints([]);
        } else if (tool === 'blur') {
            applyBlur();
        } else if (tool === 'rect' || tool === 'circle' || tool === 'arrow') {
            if (Math.abs(w) > 3 || Math.abs(h) > 3) {
                setAnnotations(prev => [...prev, { type: tool, x: start.x, y: start.y, w, h, color }]);
            }
        }
    };

    const handleTextSubmit = () => {
        if (textInput.trim()) {
            setAnnotations(prev => [...prev, { type: 'text', x: textPos.x, y: textPos.y, w: 0, h: 0, color, text: textInput }]);
        }
        setTextInput('');
        setShowTextInput(false);
    };

    const applyCrop = () => {
        if (!cropRect || !img) return;
        const canvas = document.createElement('canvas');
        canvas.width = cropRect.w;
        canvas.height = cropRect.h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, cropRect.x, cropRect.y, cropRect.w, cropRect.h, 0, 0, cropRect.w, cropRect.h);
        loadImage(canvas.toDataURL());
        setCropRect(null);
    };

    const handleUndo = () => setAnnotations(prev => prev.slice(0, -1));

    const handleClear = () => { setAnnotations([]); setCropRect(null); };

    const handleExport = () => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const link = document.createElement('a');
        link.download = 'clipnova-image.png';
        link.href = canvas.toDataURL('image/png');
        link.click();
    };

    // ── Blur tool ──
    const applyBlur = useCallback(() => {
        if (!img) return;
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const bx = Math.min(start.x, current.x);
        const by = Math.min(start.y, current.y);
        const bw = Math.abs(current.x - start.x);
        const bh = Math.abs(current.y - start.y);
        if (bw < 4 || bh < 4) return;
        // Pixelate the region as blur
        const pixelSize = Math.max(8, Math.round(Math.min(bw, bh) / 8));
        const imageData = ctx.getImageData(bx, by, bw, bh);
        for (let y = 0; y < bh; y += pixelSize) {
            for (let x = 0; x < bw; x += pixelSize) {
                const i = (y * bw + x) * 4;
                const r = imageData.data[i], g = imageData.data[i + 1], b = imageData.data[i + 2];
                for (let dy = 0; dy < pixelSize && y + dy < bh; dy++) {
                    for (let dx = 0; dx < pixelSize && x + dx < bw; dx++) {
                        const j = ((y + dy) * bw + (x + dx)) * 4;
                        imageData.data[j] = r;
                        imageData.data[j + 1] = g;
                        imageData.data[j + 2] = b;
                    }
                }
            }
        }
        ctx.putImageData(imageData, bx, by);
        // Save blurred state as new image
        loadImage(canvas.toDataURL());
    }, [img, start, current, loadImage]);

    // ── Compare (side-by-side) ──
    const [compareImg, setCompareImg] = useState<HTMLImageElement | null>(null);
    const compareRef = useRef<HTMLInputElement>(null);
    const handleCompareFile = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
            const image = new window.Image();
            image.onload = () => setCompareImg(image);
            image.src = reader.result as string;
        };
        reader.readAsDataURL(file);
        e.target.value = '';
    };

    // ── OCR Batch ──
    const [ocrResults, setOcrResults] = useState<{ name: string; text: string }[]>([]);
    const [ocrProcessing, setOcrProcessing] = useState(false);
    const ocrBatchRef = useRef<HTMLInputElement>(null);
    const handleOcrBatch = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = e.target.files;
        if (!files || files.length === 0) return;
        setOcrProcessing(true);
        const results: { name: string; text: string }[] = [];
        for (const file of Array.from(files)) {
            try {
                const base64 = await new Promise<string>((resolve) => {
                    const reader = new FileReader();
                    reader.onload = () => resolve(reader.result as string);
                    reader.readAsDataURL(file);
                });
                // Try OCR via backend, fallback to placeholder
                let text = '';
                try {
                    text = await api.ocrImage(base64);
                } catch {
                    text = `[OCR not available for ${file.name}]`;
                }
                results.push({ name: file.name, text });
            } catch {
                results.push({ name: file.name, text: '[Error reading file]' });
            }
        }
        setOcrResults(results);
        setOcrProcessing(false);
        e.target.value = '';
    };

    const tools: { id: Tool; icon: React.ReactNode; label: string }[] = [
        { id: 'crop', icon: <Crop size={14} />, label: t('imageTools.crop') },
        { id: 'rect', icon: <Square size={14} />, label: t('imageTools.rect') },
        { id: 'circle', icon: <Circle size={14} />, label: t('imageTools.circle') },
        { id: 'arrow', icon: <Minus size={14} />, label: t('imageTools.arrow') },
        { id: 'text', icon: <Type size={14} />, label: t('imageTools.text') },
        { id: 'draw', icon: <Pencil size={14} />, label: t('imageTools.draw') },
        { id: 'pick', icon: <Pipette size={14} />, label: t('imageTools.picker') },
        { id: 'blur', icon: <Blend size={14} />, label: t('imageTools.blur') },
    ];

    return (
        <div className="image-tools-view">
            <div className="image-tools-view__header">
                <Image size={20} />
                <h2>{t('imageTools.title')}</h2>
            </div>

            {!img ? (
                <div className="image-tools-view__empty">
                    <div className="image-tools-view__drop" onClick={() => fileRef.current?.click()}>
                        <Image size={32} />
                        <span>{t('imageTools.loadHint')}</span>
                        <button onClick={(e) => { e.stopPropagation(); handlePaste(); }}>
                            {t('imageTools.pasteClipboard')}
                        </button>
                    </div>
                    <input ref={fileRef} type="file" accept="image/*" onChange={handleFile} style={{ display: 'none' }} />
                </div>
            ) : (
                <div className="image-tools-view__workspace">
                    {/* Toolbar */}
                    <div className="image-tools-toolbar">
                        <div className="image-tools-toolbar__tools">
                            {tools.map(t => (
                                <button
                                    key={t.id}
                                    className={tool === t.id ? 'active' : ''}
                                    onClick={() => setTool(t.id)}
                                    title={t.label}
                                >
                                    {t.icon}
                                </button>
                            ))}
                        </div>
                        <div className="image-tools-toolbar__sep" />
                        <input type="color" value={color} onChange={e => setColor(e.target.value)} title="Color" />
                        <div className="image-tools-toolbar__sep" />
                        {cropRect && (
                            <button className="image-tools-toolbar__action" onClick={applyCrop}>
                                <Crop size={12} /> {t('imageTools.applyCrop')}
                            </button>
                        )}
                        <button className="image-tools-toolbar__action" onClick={handleUndo} disabled={annotations.length === 0}>
                            <Undo2 size={12} /> {t('imageTools.undo')}
                        </button>
                        <button className="image-tools-toolbar__action" onClick={handleClear}>
                            <Trash2 size={12} /> {t('imageTools.clear')}
                        </button>
                        <button className="image-tools-toolbar__action image-tools-toolbar__action--primary" onClick={handleExport}>
                            <Download size={12} /> {t('imageTools.export')}
                        </button>
                        <button className="image-tools-toolbar__action" onClick={() => { setImg(null); setAnnotations([]); setCropRect(null); }}>
                            {t('imageTools.newImage')}
                        </button>
                    </div>

                    {/* Canvas */}
                    <div className="image-tools-canvas-wrapper">
                        <canvas
                            ref={canvasRef}
                            className="image-tools-canvas"
                            onMouseDown={handleMouseDown}
                            onMouseMove={handleMouseMove}
                            onMouseUp={handleMouseUp}
                            onMouseLeave={() => { if (drawing) handleMouseUp(); }}
                        />
                        {showTextInput && (
                            <motion.div
                                className="image-tools-text-input"
                                initial={{ opacity: 0, scale: 0.9 }}
                                animate={{ opacity: 1, scale: 1 }}
                            >
                                <input
                                    autoFocus
                                    value={textInput}
                                    onChange={e => setTextInput(e.target.value)}
                                    onKeyDown={e => { if (e.key === 'Enter') handleTextSubmit(); if (e.key === 'Escape') setShowTextInput(false); }}
                                    placeholder={t('imageTools.textPlaceholder')}
                                />
                                <button onClick={handleTextSubmit}>{t('imageTools.addText')}</button>
                            </motion.div>
                        )}
                    </div>

                    {/* Side-by-side Compare */}
                    {compareImg && (
                        <div className="image-tools-compare">
                            <h4>{t('imageTools.compareSideBySide')}</h4>
                            <div className="image-tools-compare__panels">
                                <div className="image-tools-compare__panel">
                                    <span>{t('imageTools.original')}</span>
                                    <canvas ref={el => {
                                        if (el && img) {
                                            el.width = img.naturalWidth;
                                            el.height = img.naturalHeight;
                                            el.getContext('2d')?.drawImage(img, 0, 0);
                                        }
                                    }} className="image-tools-compare__canvas" />
                                </div>
                                <div className="image-tools-compare__panel">
                                    <span>{t('imageTools.comparison')}</span>
                                    <canvas ref={el => {
                                        if (el && compareImg) {
                                            el.width = compareImg.naturalWidth;
                                            el.height = compareImg.naturalHeight;
                                            el.getContext('2d')?.drawImage(compareImg, 0, 0);
                                        }
                                    }} className="image-tools-compare__canvas" />
                                </div>
                            </div>
                            <button className="image-tools-toolbar__action" onClick={() => setCompareImg(null)}>
                                <Trash2 size={12} /> {t('imageTools.closeCompare')}
                            </button>
                        </div>
                    )}
                </div>
            )}

            {/* Extra tools: Compare & OCR Batch */}
            <div className="image-tools-extra">
                <button className="image-tools-extra__btn" onClick={() => compareRef.current?.click()}>
                    <Columns size={14} /> {t('imageTools.compare')}
                </button>
                <input ref={compareRef} type="file" accept="image/*" onChange={handleCompareFile} style={{ display: 'none' }} />

                <button className="image-tools-extra__btn" onClick={() => ocrBatchRef.current?.click()} disabled={ocrProcessing}>
                    <ScanText size={14} /> {ocrProcessing ? t('imageTools.ocrProcessing') : t('imageTools.ocrBatch')}
                </button>
                <input ref={ocrBatchRef} type="file" accept="image/*" multiple onChange={handleOcrBatch} style={{ display: 'none' }} />
            </div>

            {/* OCR Batch Results */}
            {ocrResults.length > 0 && (
                <div className="image-tools-ocr-results">
                    <h4>{t('imageTools.ocrResults')}</h4>
                    {ocrResults.map((r, i) => (
                        <div key={i} className="image-tools-ocr-results__item">
                            <span className="image-tools-ocr-results__name">{r.name}</span>
                            <pre className="image-tools-ocr-results__text">{r.text}</pre>
                            <button onClick={() => navigator.clipboard.writeText(r.text)}>{t('imageTools.copyText')}</button>
                        </div>
                    ))}
                    <button className="image-tools-toolbar__action" onClick={() => setOcrResults([])}>
                        <Trash2 size={12} /> {t('imageTools.clearResults')}
                    </button>
                </div>
            )}
        </div>
    );
}
