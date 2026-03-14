import { useRef, useEffect, useCallback } from 'react';
import { useThemeStore } from '../../store/themeStore';
import { listen } from '@tauri-apps/api/event';

interface Particle {
    x: number; y: number; vx: number; vy: number;
    size: number; opacity: number; char?: string;
    color?: string; life?: number; maxLife?: number;
    angle?: number; rotSpeed?: number;
}

export function ParticleEngine() {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const particlesRef = useRef<Particle[]>([]);
    const rafRef = useRef<number>(0);
    const pausedRef = useRef(false);
    const { currentTheme, effectIntensity } = useThemeStore();

    const getColors = useCallback(() => {
        const s = getComputedStyle(document.documentElement);
        const primary = s.getPropertyValue('--color-primary').trim() || '#00D4FF';
        const secondary = s.getPropertyValue('--color-secondary').trim() || '#7C3AED';
        return { primary, secondary };
    }, []);

    const hexToRgb = (hex: string) => {
        const r = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
        return r ? { r: parseInt(r[1], 16), g: parseInt(r[2], 16), b: parseInt(r[3], 16) } : { r: 0, g: 212, b: 255 };
    };

    // Listen for Tauri window visibility changes to pause/resume
    useEffect(() => {
        let unlisten: (() => void) | null = null;

        // Pause when page is hidden (browser minimize)
        const onVisChange = () => { pausedRef.current = document.hidden; };
        document.addEventListener('visibilitychange', onVisChange);

        // Listen for Tauri-specific window focus/blur events
        const setupTauriListeners = async () => {
            try {
                const u1 = await listen('tauri://blur', () => { pausedRef.current = true; });
                const u2 = await listen('tauri://focus', () => { pausedRef.current = false; });
                unlisten = () => { u1(); u2(); };
            } catch (_) { /* not in Tauri context */ }
        };
        setupTauriListeners();

        return () => {
            document.removeEventListener('visibilitychange', onVisChange);
            if (unlisten) unlisten();
        };
    }, []);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const resize = () => { canvas.width = window.innerWidth; canvas.height = window.innerHeight; };
        resize();
        window.addEventListener('resize', resize);

        const { primary, secondary } = getColors();
        const pRgb = hexToRgb(primary);
        const sRgb = hexToRgb(secondary);
        const baseCount = 20;
        const count = Math.max(8, Math.floor(baseCount * (effectIntensity / 100)));
        const effect = currentTheme.effect;

        const init = () => {
            const w = canvas.width, h = canvas.height;
            particlesRef.current = [];
            for (let i = 0; i < count; i++) {
                const p: Particle = {
                    x: Math.random() * w, y: Math.random() * h,
                    vx: 0, vy: 0, size: 1, opacity: 0.5,
                };
                switch (effect) {
                    case 'matrix': case 'code-rain':
                        p.x = Math.random() * w;
                        p.y = Math.random() * h;
                        p.vy = 1.5 + Math.random() * 4;
                        p.opacity = 0.4 + Math.random() * 0.6;
                        p.size = 12 + Math.random() * 6;
                        p.char = effect === 'matrix'
                            ? String.fromCharCode(0x30A0 + Math.floor(Math.random() * 96))
                            : '{}[]();:=><+-*/|&!?.#@$'.charAt(Math.floor(Math.random() * 23));
                        break;
                    case 'rain':
                        p.vy = 4 + Math.random() * 6;
                        p.size = 1.5;
                        p.opacity = 0.15 + Math.random() * 0.35;
                        break;
                    case 'snow':
                        p.vx = (Math.random() - 0.5) * 0.5;
                        p.vy = 0.4 + Math.random() * 1;
                        p.size = 1.5 + Math.random() * 4;
                        p.opacity = 0.4 + Math.random() * 0.5;
                        break;
                    case 'petals':
                        p.vx = (Math.random() - 0.5) * 0.6;
                        p.vy = 0.5 + Math.random() * 1.2;
                        p.size = 5 + Math.random() * 8;
                        p.opacity = 0.5 + Math.random() * 0.4;
                        p.angle = Math.random() * Math.PI * 2;
                        p.rotSpeed = (Math.random() - 0.5) * 0.04;
                        break;
                    case 'bubbles':
                        p.vy = -(0.4 + Math.random() * 1);
                        p.vx = (Math.random() - 0.5) * 0.4;
                        p.size = 3 + Math.random() * 12;
                        p.opacity = 0.15 + Math.random() * 0.25;
                        break;
                    case 'fireflies':
                        p.vx = (Math.random() - 0.5) * 0.6;
                        p.vy = (Math.random() - 0.5) * 0.6;
                        p.size = 2.5 + Math.random() * 4;
                        p.opacity = 0;
                        p.life = Math.random() * 200;
                        p.maxLife = 80 + Math.random() * 160;
                        break;
                    case 'lava':
                        p.y = canvas.height + Math.random() * 80;
                        p.vy = -(0.6 + Math.random() * 2);
                        p.vx = (Math.random() - 0.5) * 0.6;
                        p.size = 4 + Math.random() * 12;
                        p.opacity = 0.4 + Math.random() * 0.5;
                        break;
                    case 'crystals':
                        p.vx = (Math.random() - 0.5) * 0.25;
                        p.vy = (Math.random() - 0.5) * 0.25;
                        p.size = 4 + Math.random() * 8;
                        p.opacity = 0.25 + Math.random() * 0.35;
                        p.angle = Math.random() * Math.PI * 2;
                        p.rotSpeed = (Math.random() - 0.5) * 0.015;
                        break;
                    default:
                        p.vx = (Math.random() - 0.5) * 0.5;
                        p.vy = (Math.random() - 0.5) * 0.5;
                        p.size = 1 + Math.random() * 2.5;
                        p.opacity = 0.3 + Math.random() * 0.5;
                }
                particlesRef.current.push(p);
            }
        };
        init();

        let lastTime = 0;
        const fpsInterval = 1000 / 30; // 30fps — smooth ambient effects

        const animate = (ts: number) => {
            // Fully stop rendering when paused (window hidden/blurred) — no rAF call!
            if (pausedRef.current) {
                // Check every 500ms if we should resume
                setTimeout(() => { rafRef.current = requestAnimationFrame(animate); }, 500);
                return;
            }
            const delta = ts - lastTime;
            if (delta < fpsInterval) { rafRef.current = requestAnimationFrame(animate); return; }
            lastTime = ts;

            const w = canvas.width, h = canvas.height;
            ctx.clearRect(0, 0, w, h);
            const particles = particlesRef.current;

            switch (effect) {
                case 'matrix': case 'code-rain':
                    drawMatrix(ctx, particles, w, h, pRgb, effect);
                    break;
                case 'rain':
                    drawRain(ctx, particles, w, h, pRgb);
                    break;
                case 'snow':
                    drawSnow(ctx, particles, w, h);
                    break;
                case 'petals':
                    drawPetals(ctx, particles, w, h, pRgb, sRgb);
                    break;
                case 'bubbles':
                    drawBubbles(ctx, particles, w, h, pRgb);
                    break;
                case 'fireflies':
                    drawFireflies(ctx, particles, w, h, pRgb);
                    break;
                case 'lava':
                    drawLava(ctx, particles, w, h);
                    break;
                case 'crystals':
                    drawCrystals(ctx, particles, w, h, pRgb, sRgb);
                    break;
                case 'aurora':
                    drawAurora(ctx, w, h, ts, pRgb, sRgb);
                    break;
                case 'grid':
                    drawGrid(ctx, w, h, ts, pRgb);
                    drawParticles(ctx, particles, w, h, pRgb);
                    break;
                case 'waves':
                    drawWaves(ctx, w, h, ts, pRgb, sRgb);
                    break;
                case 'hologram':
                    drawHologram(ctx, w, h, ts, pRgb, sRgb);
                    break;
                default:
                    drawParticles(ctx, particles, w, h, pRgb);
            }

            rafRef.current = requestAnimationFrame(animate);
        };

        if (effectIntensity > 0 && effect !== 'none') rafRef.current = requestAnimationFrame(animate);

        return () => {
            window.removeEventListener('resize', resize);
            cancelAnimationFrame(rafRef.current);
        };
    }, [currentTheme, effectIntensity, getColors]);

    if (effectIntensity === 0 || currentTheme.effect === 'none') return null;

    return <canvas ref={canvasRef} style={{ position: 'fixed', inset: 0, zIndex: 0, pointerEvents: 'none', willChange: 'transform', transform: 'translateZ(0)' }} />;
}

// === EFFECT RENDERERS (no shadowBlur — GPU expensive) ===

type RGB = { r: number; g: number; b: number };

function drawParticles(ctx: CanvasRenderingContext2D, particles: Particle[], w: number, h: number, c: RGB) {
    for (const p of particles) {
        p.x += p.vx; p.y += p.vy;
        if (p.x < 0) p.x = w; if (p.x > w) p.x = 0;
        if (p.y < 0) p.y = h; if (p.y > h) p.y = 0;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${c.r},${c.g},${c.b},${p.opacity})`;
        ctx.fill();
    }
    // connections — limited
    const connectDist = 100;
    const len = Math.min(particles.length, 20);
    for (let i = 0; i < len; i++) {
        for (let j = i + 1; j < len; j++) {
            const dx = particles[i].x - particles[j].x;
            const dy = particles[i].y - particles[j].y;
            const distSq = dx * dx + dy * dy;
            if (distSq < connectDist * connectDist) {
                const dist = Math.sqrt(distSq);
                ctx.beginPath();
                ctx.moveTo(particles[i].x, particles[i].y);
                ctx.lineTo(particles[j].x, particles[j].y);
                ctx.strokeStyle = `rgba(${c.r},${c.g},${c.b},${(1 - dist / connectDist) * 0.18})`;
                ctx.lineWidth = 0.6;
                ctx.stroke();
            }
        }
    }
}

function drawMatrix(ctx: CanvasRenderingContext2D, particles: Particle[], w: number, h: number, c: RGB, type: string) {
    for (const p of particles) {
        p.y += p.vy;
        if (p.y > h) { p.y = -20; p.x = Math.random() * w; }
        if (Math.random() < 0.03) {
            p.char = type === 'matrix'
                ? String.fromCharCode(0x30A0 + Math.floor(Math.random() * 96))
                : '{}[]();:=><+-*/|&!?.#@$'.charAt(Math.floor(Math.random() * 23));
        }
        ctx.font = `${p.size}px monospace`;
        ctx.fillStyle = `rgba(${c.r},${c.g},${c.b},${p.opacity})`;
        ctx.fillText(p.char || '0', p.x, p.y);
        // Simple trail (no shadowBlur)
        for (let t = 1; t <= 3; t++) {
            const trailOpacity = p.opacity * (1 - t * 0.3);
            if (trailOpacity <= 0) break;
            ctx.fillStyle = `rgba(${c.r},${c.g},${c.b},${trailOpacity * 0.3})`;
            ctx.fillText(p.char || '0', p.x, p.y - t * (p.size + 2));
        }
    }
}

function drawRain(ctx: CanvasRenderingContext2D, particles: Particle[], w: number, h: number, c: RGB) {
    for (const p of particles) {
        p.y += p.vy;
        if (p.y > h) { p.y = -10; p.x = Math.random() * w; }
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + 0.5, p.y + 15);
        ctx.strokeStyle = `rgba(${c.r},${c.g},${c.b},${p.opacity})`;
        ctx.lineWidth = p.size;
        ctx.stroke();
    }
}

function drawSnow(ctx: CanvasRenderingContext2D, particles: Particle[], w: number, h: number) {
    for (const p of particles) {
        p.x += p.vx + Math.sin(p.y * 0.008) * 0.4;
        p.y += p.vy;
        if (p.y > h) { p.y = -5; p.x = Math.random() * w; }
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,255,255,${p.opacity})`;
        ctx.fill();
    }
}

function drawPetals(ctx: CanvasRenderingContext2D, particles: Particle[], w: number, h: number, c: RGB, s: RGB) {
    for (const p of particles) {
        p.x += p.vx + Math.sin(p.y * 0.004) * 0.7;
        p.y += p.vy;
        p.angle = (p.angle || 0) + (p.rotSpeed || 0.02);
        if (p.y > h + 10) { p.y = -15; p.x = Math.random() * w; }
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size * 0.5, p.size, 0, 0, Math.PI * 2);
        const mix = Math.sin(p.y * 0.008) * 0.5 + 0.5;
        const r = Math.round(c.r + (s.r - c.r) * mix);
        const g = Math.round(c.g + (s.g - c.g) * mix);
        const b = Math.round(c.b + (s.b - c.b) * mix);
        ctx.fillStyle = `rgba(${r},${g},${b},${p.opacity})`;
        ctx.fill();
        ctx.restore();
    }
}

function drawBubbles(ctx: CanvasRenderingContext2D, particles: Particle[], w: number, h: number, c: RGB) {
    for (const p of particles) {
        p.x += p.vx + Math.sin(p.y * 0.006) * 0.4;
        p.y += p.vy;
        if (p.y < -p.size * 2) { p.y = h + p.size; p.x = Math.random() * w; }
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${c.r},${c.g},${c.b},${p.opacity})`;
        ctx.lineWidth = 0.8;
        ctx.stroke();
    }
}

function drawFireflies(ctx: CanvasRenderingContext2D, particles: Particle[], w: number, h: number, c: RGB) {
    for (const p of particles) {
        p.x += p.vx + Math.sin((p.life || 0) * 0.02) * 0.4;
        p.y += p.vy + Math.cos((p.life || 0) * 0.015) * 0.4;
        p.life = (p.life || 0) + 1;
        if (p.life > (p.maxLife || 200)) { p.life = 0; p.x = Math.random() * w; p.y = Math.random() * h; }
        if (p.x < 0) p.x = w; if (p.x > w) p.x = 0;
        if (p.y < 0) p.y = h; if (p.y > h) p.y = 0;
        const glow = Math.sin((p.life / (p.maxLife || 200)) * Math.PI);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.5 + glow * 0.5), 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${c.r},${c.g},${c.b},${glow * 0.7})`;
        ctx.fill();
    }
}

function drawLava(ctx: CanvasRenderingContext2D, particles: Particle[], w: number, h: number) {
    for (const p of particles) {
        p.x += p.vx + Math.sin(p.y * 0.008) * 0.4;
        p.y += p.vy;
        p.opacity *= 0.998;
        if (p.y < -p.size * 2 || p.opacity < 0.05) {
            p.y = h + 20; p.x = Math.random() * w;
            p.opacity = 0.4 + Math.random() * 0.5;
        }
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,150,30,${p.opacity})`;
        ctx.fill();
    }
}

function drawCrystals(ctx: CanvasRenderingContext2D, particles: Particle[], w: number, h: number, c: RGB, s: RGB) {
    for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.angle = (p.angle || 0) + (p.rotSpeed || 0.01);
        if (p.x < 0) p.x = w; if (p.x > w) p.x = 0;
        if (p.y < 0) p.y = h; if (p.y > h) p.y = 0;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.beginPath();
        ctx.moveTo(0, -p.size);
        ctx.lineTo(p.size * 0.6, 0);
        ctx.lineTo(0, p.size);
        ctx.lineTo(-p.size * 0.6, 0);
        ctx.closePath();
        ctx.fillStyle = `rgba(${c.r},${c.g},${c.b},${p.opacity * 0.2})`;
        ctx.strokeStyle = `rgba(${s.r},${s.g},${s.b},${p.opacity * 0.8})`;
        ctx.lineWidth = 0.8;
        ctx.fill();
        ctx.stroke();
        ctx.restore();
    }
}

function drawAurora(ctx: CanvasRenderingContext2D, w: number, h: number, time: number, c: RGB, s: RGB) {
    const bands = 4;
    for (let b = 0; b < bands; b++) {
        ctx.beginPath();
        const baseY = h * 0.2 + b * (h * 0.1);
        const offset = time * 0.0004 + b * 1.2;
        ctx.moveTo(0, baseY);
        for (let x = 0; x <= w; x += 10) { // step 10 — fast path
            const y = baseY
                + Math.sin(x * 0.003 + offset) * 50
                + Math.sin(x * 0.006 + offset * 1.3) * 25;
            ctx.lineTo(x, y);
        }
        ctx.lineTo(w, h);
        ctx.lineTo(0, h);
        ctx.closePath();
        const mix = b / bands;
        const r = Math.round(c.r + (s.r - c.r) * mix);
        const g = Math.round(c.g + (s.g - c.g) * mix);
        const bl = Math.round(c.b + (s.b - c.b) * mix);
        ctx.fillStyle = `rgba(${r},${g},${bl},${0.06 - b * 0.008})`;
        ctx.fill();
    }
}

function drawGrid(ctx: CanvasRenderingContext2D, w: number, h: number, time: number, c: RGB) {
    const vanishY = h * 0.35;
    ctx.strokeStyle = `rgba(${c.r},${c.g},${c.b},0.1)`;
    ctx.lineWidth = 0.6;
    for (let i = 0; i < 15; i++) {
        const progress = (i / 15 + (time * 0.00015) % 1) % 1;
        const y = vanishY + progress * progress * (h - vanishY);
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
    for (let x = -w; x <= w * 2; x += 60) {
        const topX = w / 2 + (x - w / 2) * 0.05;
        ctx.beginPath(); ctx.moveTo(topX, vanishY); ctx.lineTo(x, h); ctx.stroke();
    }
}

function drawWaves(ctx: CanvasRenderingContext2D, w: number, h: number, time: number, c: RGB, s: RGB) {
    for (let wave = 0; wave < 3; wave++) {
        ctx.beginPath();
        const offset = time * 0.0006 + wave * 1.5;
        const baseY = h * 0.55 + wave * 35;
        ctx.moveTo(0, h);
        for (let x = 0; x <= w; x += 8) {
            const y = baseY + Math.sin(x * 0.004 + offset) * 30 + Math.sin(x * 0.008 + offset * 1.5) * 15;
            ctx.lineTo(x, y);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        const mix = wave / 3;
        const r = Math.round(c.r + (s.r - c.r) * mix);
        const g = Math.round(c.g + (s.g - c.g) * mix);
        const b = Math.round(c.b + (s.b - c.b) * mix);
        ctx.fillStyle = `rgba(${r},${g},${b},${0.05 - wave * 0.01})`;
        ctx.fill();
    }
}

function drawHologram(ctx: CanvasRenderingContext2D, w: number, h: number, time: number, c: RGB, _s: RGB) {
    const scanY = (time * 0.06) % h;
    const scanGrad = ctx.createLinearGradient(0, scanY - 30, 0, scanY + 30);
    scanGrad.addColorStop(0, 'transparent');
    scanGrad.addColorStop(0.5, `rgba(${c.r},${c.g},${c.b},0.06)`);
    scanGrad.addColorStop(1, 'transparent');
    ctx.fillStyle = scanGrad;
    ctx.fillRect(0, scanY - 30, w, 60);
    for (let i = 0; i < 8; i++) {
        const y = (scanY + i * (h / 8)) % h;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.strokeStyle = `rgba(${c.r},${c.g},${c.b},0.03)`;
        ctx.lineWidth = 0.5;
        ctx.stroke();
    }
}
