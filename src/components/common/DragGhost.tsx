// DragGhost.tsx — Floating ghost element during custom clip drag
import { useEffect } from 'react';
import { useDragClipStore } from '../../store/dragClipStore';
import './DragGhost.css';

export function DragGhost() {
  const isDragging = useDragClipStore((s) => s.isDragging);
  const mouseX = useDragClipStore((s) => s.mouseX);
  const mouseY = useDragClipStore((s) => s.mouseY);
  const draggedClips = useDragClipStore((s) => s.draggedClips);
  const cancelDrag = useDragClipStore((s) => s.cancelDrag);

  // Global mouse move + mouse up
  useEffect(() => {
    if (!isDragging) return;

    const handleMove = (e: MouseEvent) => {
      useDragClipStore.getState().updatePosition(e.clientX, e.clientY);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancelDrag();
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isDragging, cancelDrag]);

  if (!isDragging || draggedClips.length === 0) return null;

  const badgeMap: Record<string, string> = {
    text: 'TEXT', code: 'CODE', link: 'LINK', image: 'IMG', file: 'FILE',
  };

  return (
    <div
      className="cn-drag-ghost"
      style={{
        transform: `translate(${mouseX + 12}px, ${mouseY - 12}px)`,
      }}
    >
      <span className="cn-drag-ghost__badge">
        {badgeMap[draggedClips[0].content_type] ?? 'TEXT'}
      </span>
      <span className="cn-drag-ghost__label">
        {draggedClips.length === 1
          ? (draggedClips[0].content.slice(0, 40) || 'clip')
          : `${draggedClips.length} clips`}
      </span>
      {draggedClips.length > 1 && (
        <span className="cn-drag-ghost__count">{draggedClips.length}</span>
      )}
    </div>
  );
}
