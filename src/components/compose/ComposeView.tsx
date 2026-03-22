import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useComposeStore } from '../../store/composeStore';
import { DocumentList } from './DocumentList';
import { ComposeToolbar } from './ComposeToolbar';
import { ComposeBuilder } from './ComposeBuilder';
import { PreviewPanel } from './PreviewPanel';
import './ComposeView.css';

export function ComposeView() {
  const { t } = useTranslation();
  const activeDocument = useComposeStore((s) => s.activeDocument);
  const isLoading = useComposeStore((s) => s.isLoading);
  const loadDocuments = useComposeStore((s) => s.loadDocuments);
  const loadAiAvailability = useComposeStore((s) => s.loadAiAvailability);

  const [showPreview, setShowPreview] = useState(false);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  useEffect(() => {
    if (!activeDocument) {
      return;
    }

    void loadAiAvailability();
  }, [activeDocument, loadAiAvailability]);

  if (!activeDocument) {
    return <DocumentList />;
  }

  return (
    <div className="cn-compose-view">
      <ComposeToolbar showPreview={showPreview} onTogglePreview={() => setShowPreview(!showPreview)} />
      <div className="cn-compose-view__builder-shell">
        <div className="cn-compose-view__builder-surface">
          <ComposeBuilder />
          {isLoading && (
            <div className="cn-compose-view__loading-overlay">
              <span className="cn-compose-view__loading-label">{t('status.loading')}</span>
            </div>
          )}
        </div>
      </div>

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
