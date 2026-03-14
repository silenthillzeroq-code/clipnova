import { useEffect, useRef } from 'react';
import { useThemeStore } from '../../store/themeStore';
import './GradientMesh.css';

export function GradientMesh() {
    const containerRef = useRef<HTMLDivElement>(null);
    const { effectIntensity } = useThemeStore();

    useEffect(() => {
        const el = containerRef.current;
        if (!el) return;

        // Read theme colors
        const style = getComputedStyle(document.documentElement);
        const primary = style.getPropertyValue('--color-primary').trim() || '#00D4FF';
        const secondary = style.getPropertyValue('--color-secondary').trim() || '#7C3AED';

        // Create animated blobs
        const blobs = el.querySelectorAll<HTMLDivElement>('.gradient-mesh__blob');
        blobs[0]?.style.setProperty('--blob-color', primary);
        blobs[1]?.style.setProperty('--blob-color', secondary);
        blobs[2]?.style.setProperty('--blob-color', primary);
    }, []);

    if (effectIntensity === 0) return null;

    const opacity = Math.min(effectIntensity / 100, 0.6);

    return (
        <div className="gradient-mesh" ref={containerRef} style={{ opacity }}>
            <div className="gradient-mesh__blob gradient-mesh__blob--1" />
            <div className="gradient-mesh__blob gradient-mesh__blob--2" />
            <div className="gradient-mesh__blob gradient-mesh__blob--3" />
        </div>
    );
}
