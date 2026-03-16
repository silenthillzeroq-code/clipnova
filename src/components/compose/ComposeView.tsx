// ComposeView.tsx — Main compose section: Document List ↔ Canvas + Preview
import { useEffect, useState, useCallback, useRef } from 'react';
import { useComposeStore } from '../../store/composeStore';
import { DocumentList } from './DocumentList';
import { ComposeToolbar } from './ComposeToolbar';
import { ComposeCanvas } from './ComposeCanvas';
import { PreviewPanel } from './PreviewPanel';
import './ComposeView.css';

export function ComposeView() {
  const activeDocument = useComposeStore((s) => s.activeDocument);
  const loadDocuments = useComposeStore((s) => s.loadDocuments);

  // Preview panel width (persisted in state, default 35%)
  const [previewWidth, setPreviewWidth] = useState(35);
  const [showPreview, setShowPreview] = useState(true);
  const containerRef = useRef<HTMLDivElement>(null);
  const isDragging = useRef(false);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  // ── Resize handling ─────────────────────────
  const handleResizeStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    isDragging.current = true;

    const handleMove = (me: MouseEvent) => {
      if (!isDragging.current || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const totalWidth = rect.width;
      const fromRight = rect.right - me.clientX;
      const pct = Math.max(20, Math.min(60, (fromRight / totalWidth) * 100));
      setPreviewWidth(pct);
    };

    const handleUp = () => {
      isDragging.current = false;
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
  }, []);

  if (!activeDocument) {
    return <DocumentList />;
  }

  return (
    <div className="cn-compose-view">
      <ComposeToolbar showPreview={showPreview} onTogglePreview={() => setShowPreview(!showPreview)} />
      <div className="cn-compose-view__workspace" ref={containerRef}>
        <div
          className="cn-compose-view__canvas-area"
          style={showPreview ? { flex: `0 0 ${100 - previewWidth}%` } : undefined}
        >
          <ComposeCanvas />
        </div>
        {showPreview && (
          <div
            className="cn-compose-view__preview-area"
            style={{ flex: `0 0 ${previewWidth}%` }}
          >
            <div
              className="cn-compose-view__resize-handle"
              onMouseDown={handleResizeStart}
            />
            <PreviewPanel />
          </div>
        )}
      </div>
    </div>
  );
}
