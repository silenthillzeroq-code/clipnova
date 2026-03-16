// VersionHistory.tsx — Timeline UI for document snapshots
import { useCallback, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, RotateCcw, Trash2, Camera, Clock, CheckCircle2 } from 'lucide-react';
import { useComposeStore } from '../../store/composeStore';
import './VersionHistory.css';

interface VersionHistoryProps {
  onClose: () => void;
}

export function VersionHistory({ onClose }: VersionHistoryProps) {
  const snapshots = useComposeStore((s) => s.snapshots);
  const deleteSnapshot = useComposeStore((s) => s.deleteSnapshot);
  const restoreSnapshot = useComposeStore((s) => s.restoreSnapshot);
  const createSnapshot = useComposeStore((s) => s.createSnapshot);

  // Esc to close
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleRestore = useCallback(
    async (snapshotId: string) => {
      await restoreSnapshot(snapshotId);
      onClose();
    },
    [restoreSnapshot, onClose],
  );

  const handleDelete = useCallback(
    (snapshotId: string) => {
      deleteSnapshot(snapshotId);
    },
    [deleteSnapshot],
  );

  const handleManualSave = useCallback(() => {
    createSnapshot(`Manual save ${new Date().toLocaleTimeString()}`);
  }, [createSnapshot]);

  // Sort snapshots newest first
  const sortedSnapshots = [...snapshots].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );

  return createPortal(
    <>
      {/* Backdrop */}
      <div className="cn-vh-backdrop" onClick={onClose} />
      
      {/* Sidebar Panel */}
      <div className="cn-vh-panel">
        {/* Header */}
        <div className="cn-vh-header">
          <div className="cn-vh-header-title">
            <Clock size={16} />
            <span>VERSION HISTORY</span>
          </div>
          <button className="cn-vh-close" onClick={onClose} title="Close (Esc)">
            <X size={16} />
          </button>
        </div>

        {/* Current State / Save New */}
        <div className="cn-vh-current">
          <div className="cn-vh-current-info">
            <span className="cn-vh-current-label">Current State</span>
            <span className="cn-vh-current-desc">Unsaved changes will be lost if you restore a previous version.</span>
          </div>
          <button className="cn-vh-save-btn" onClick={handleManualSave}>
            <Camera size={14} />
            SAVE NOW
          </button>
        </div>

        {/* Timeline */}
        <div className="cn-vh-timeline">
          {sortedSnapshots.length === 0 ? (
            <div className="cn-vh-empty">
              <Clock size={32} strokeWidth={1} style={{ opacity: 0.2, marginBottom: 8 }} />
              NO SNAPSHOTS YET
            </div>
          ) : (
            sortedSnapshots.map((snap, index) => {
              const date = new Date(snap.created_at);
              const isAuto = snap.name.toLowerCase().includes('auto');
              
              const dateStr = date.toLocaleDateString(undefined, {
                month: 'short',
                day: 'numeric',
              });
              const timeStr = date.toLocaleTimeString(undefined, {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              });

              // Check if blocks list exists to count them, if snap.blocks_json exists
              let blockCount = 0;
              try {
                if (snap.blocks_json) {
                  blockCount = JSON.parse(snap.blocks_json).length;
                }
              } catch { /* */ }

              return (
                <div key={snap.id} className="cn-vh-node">
                  {/* Timeline line and dot */}
                  <div className="cn-vh-track">
                    <div className={`cn-vh-dot${index === 0 ? ' cn-vh-dot--latest' : ''}`} />
                    {index < sortedSnapshots.length - 1 && <div className="cn-vh-line" />}
                  </div>

                  {/* Node Content */}
                  <div className="cn-vh-card">
                    <div className="cn-vh-card-header">
                      <div className="cn-vh-card-title">
                        {isAuto ? <Clock size={12} /> : <CheckCircle2 size={12} />}
                        <span className="cn-vh-name">{snap.name}</span>
                      </div>
                      <div className="cn-vh-card-time">
                        {dateStr} • {timeStr}
                      </div>
                    </div>

                    <div className="cn-vh-card-details">
                      {blockCount > 0 ? `${blockCount} blocks` : 'Snapshot'}
                    </div>

                    <div className="cn-vh-card-actions">
                      <button
                        className="cn-vh-btn cn-vh-btn--restore"
                        onClick={() => handleRestore(snap.id)}
                      >
                        <RotateCcw size={12} />
                        RESTORE
                      </button>
                      <button
                        className="cn-vh-btn cn-vh-btn--delete"
                        onClick={() => handleDelete(snap.id)}
                        title="Delete this version"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </>,
    document.body
  );
}
