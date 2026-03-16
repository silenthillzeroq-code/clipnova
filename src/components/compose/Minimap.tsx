// Minimap.tsx — Navigation minimap overlay for ComposeCanvas
import { useCallback, useRef } from 'react';
import { useComposeStore } from '../../store/composeStore';
import './Minimap.css';

export function Minimap() {
  const blocks = useComposeStore((s) => s.blocks);
  const panOffset = useComposeStore((s) => s.panOffset);
  const zoom = useComposeStore((s) => s.zoom);
  const setPanOffset = useComposeStore((s) => s.setPanOffset);
  const selectedBlockId = useComposeStore((s) => s.selectedBlockId);

  const mapRef = useRef<HTMLDivElement>(null);

  // Calculate bounds of all blocks
  const bounds = (() => {
    if (blocks.length === 0) return { minX: 0, minY: 0, maxX: 800, maxY: 600 };
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const b of blocks) {
      minX = Math.min(minX, b.x);
      minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.x + (b.width || 220));
      maxY = Math.max(maxY, b.y + (b.height || 120));
    }
    // Add padding
    const pad = 100;
    return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
  })();

  const worldW = bounds.maxX - bounds.minX;
  const worldH = bounds.maxY - bounds.minY;

  // Minimap dimensions
  const MAP_W = 160;
  const MAP_H = 100;
  const scaleX = MAP_W / worldW;
  const scaleY = MAP_H / worldH;
  const scale = Math.min(scaleX, scaleY);

  // Click to pan
  const handleClick = useCallback(
    (e: React.MouseEvent) => {
      const rect = mapRef.current?.getBoundingClientRect();
      if (!rect) return;
      const mx = (e.clientX - rect.left) / scale + bounds.minX;
      const my = (e.clientY - rect.top) / scale + bounds.minY;
      // Center viewport on clicked point
      setPanOffset({ x: -mx * zoom + 400, y: -my * zoom + 300 });
    },
    [scale, bounds.minX, bounds.minY, zoom, setPanOffset],
  );

  if (blocks.length === 0) return null;

  // Viewport indicator
  const vpX = (-panOffset.x / zoom - bounds.minX) * scale;
  const vpY = (-panOffset.y / zoom - bounds.minY) * scale;
  const vpW = (800 / zoom) * scale; // approximate viewport width
  const vpH = (500 / zoom) * scale;

  return (
    <div className="cn-minimap" ref={mapRef} onClick={handleClick}>
      {/* Block dots */}
      {blocks.map((b) => (
        <div
          key={b.id}
          className={`cn-minimap__block${b.id === selectedBlockId ? ' cn-minimap__block--selected' : ''}`}
          style={{
            left: (b.x - bounds.minX) * scale,
            top: (b.y - bounds.minY) * scale,
            width: Math.max(4, (b.width || 220) * scale),
            height: Math.max(3, (b.height || 120) * scale),
          }}
        />
      ))}
      {/* Viewport rectangle */}
      <div
        className="cn-minimap__viewport"
        style={{
          left: vpX,
          top: vpY,
          width: Math.min(vpW, MAP_W),
          height: Math.min(vpH, MAP_H),
        }}
      />
    </div>
  );
}
