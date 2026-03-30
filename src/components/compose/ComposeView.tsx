import { Suspense, lazy, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useComposeStore } from '../../store/composeStore';
import { DocumentList } from './DocumentList';
import './ComposeView.css';

const LazyComposeWorkspace = lazy(async () => {
  const module = await import('./ComposeWorkspace');
  return { default: module.ComposeWorkspace };
});

export function ComposeView() {
  const { t } = useTranslation();
  const activeDocument = useComposeStore((s) => s.activeDocument);
  const isLoading = useComposeStore((s) => s.isLoading);
  const loadDocuments = useComposeStore((s) => s.loadDocuments);
  const loadAiAvailability = useComposeStore((s) => s.loadAiAvailability);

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
    <Suspense
      fallback={
        <div className="cn-compose-view">
          <div className="cn-compose-view__builder-shell">
            <div className="cn-compose-view__builder-surface">
              {isLoading && (
                <div className="cn-compose-view__loading-overlay">
                  <span className="cn-compose-view__loading-label">{t('status.loading')}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      }
    >
      <LazyComposeWorkspace />
    </Suspense>
  );
}
