// ComposeView.tsx — Main compose section: Document List ↔ Canvas + Preview Popup
import { useEffect, useState } from 'react';
import { useComposeStore } from '../../store/composeStore';
import { DocumentList } from './DocumentList';
import { ComposeToolbar } from './ComposeToolbar';
import { ComposeCanvas } from './ComposeCanvas';
import { PreviewPanel } from './PreviewPanel';
import './ComposeView.css';

export function ComposeView() {
  const activeDocument = useComposeStore((s) => s.activeDocument);
  const loadDocuments = useComposeStore((s) => s.loadDocuments);

  const [showPreview, setShowPreview] = useState(false);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  if (!activeDocument) {
    return <DocumentList />;
  }

  return (
    <div className="cn-compose-view">
      <ComposeToolbar showPreview={showPreview} onTogglePreview={() => setShowPreview(!showPreview)} />
      <div className="cn-compose-view__workspace">
        <div className="cn-compose-view__canvas-area">
          <ComposeCanvas />
        </div>
      </div>

      {/* Preview overlay popup */}
      {showPreview && (
        <div className="cn-compose-view__preview-overlay">
          <div className="cn-compose-view__preview-backdrop" onClick={() => setShowPreview(false)} />
          <div className="cn-compose-view__preview-popup">
            <PreviewPanel />
          </div>
        </div>
      )}
    </div>
  );
}
