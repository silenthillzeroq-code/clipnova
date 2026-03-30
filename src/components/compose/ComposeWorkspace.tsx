import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useComposeStore } from '../../store/composeStore';
import { ComposeToolbar } from './ComposeToolbar';
import { ComposeBuilder } from './ComposeBuilder';
import { PreviewPanel } from './PreviewPanel';

export function ComposeWorkspace() {
  const { t } = useTranslation();
  const isLoading = useComposeStore((s) => s.isLoading);
  const [showPreview, setShowPreview] = useState(false);

  return (
    <div className="cn-compose-view">
      <ComposeToolbar
        showPreview={showPreview}
        onTogglePreview={() => setShowPreview((prev) => !prev)}
      />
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
