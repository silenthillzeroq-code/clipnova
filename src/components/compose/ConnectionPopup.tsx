// ConnectionPopup.tsx — Context menu for a connection (type, label, delete)
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { IconDelete, IconTag } from '../common/BrutalIcons';
import type { ComposeConnection } from '../../lib/types';
import { useComposeStore } from '../../store/composeStore';
import { invoke } from '@tauri-apps/api/core';
import './ConnectionPopup.css';

const CONNECTION_TYPES = [
  { id: 'flow', label: 'Flow' },
  { id: 'related', label: 'Related' },
  { id: 'contains', label: 'Contains' },
  { id: 'contradicts', label: 'Contradicts' },
] as const;

interface ConnectionPopupProps {
  connection: ComposeConnection;
  x: number;
  y: number;
  onClose: () => void;
}

export function ConnectionPopup({ connection, x, y, onClose }: ConnectionPopupProps) {
  const { t } = useTranslation();
  const deleteConnection = useComposeStore((s) => s.deleteConnection);
  const ref = useRef<HTMLDivElement>(null);

  const [labelDraft, setLabelDraft] = useState(connection.label || '');
  const [showLabelInput, setShowLabelInput] = useState(false);

  // Close on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [onClose]);

  // Close on Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [onClose]);

  const handleDelete = useCallback(() => {
    deleteConnection(connection.id);
    onClose();
  }, [connection.id, deleteConnection, onClose]);

  const handleTypeChange = useCallback(
    async (connType: string) => {
      try {
        const updated = { ...connection, conn_type: connType };
        await invoke('update_compose_connection', { connection: updated });
        // Reload connections
        if (connection.document_id) {
          const connections = await invoke<ComposeConnection[]>('get_compose_connections', {
            documentId: connection.document_id,
          });
          useComposeStore.setState({ connections });
        }
      } catch (error) {
        console.error('[ConnectionPopup] update type failed:', error);
      }
      onClose();
    },
    [connection, onClose],
  );

  const handleLabelSave = useCallback(async () => {
    try {
      const updated = { ...connection, label: labelDraft.trim() || null };
      await invoke('update_compose_connection', { connection: updated });
      if (connection.document_id) {
        const connections = await invoke<ComposeConnection[]>('get_compose_connections', {
          documentId: connection.document_id,
        });
        useComposeStore.setState({ connections });
      }
    } catch (error) {
      console.error('[ConnectionPopup] update label failed:', error);
    }
    setShowLabelInput(false);
    onClose();
  }, [connection, labelDraft, onClose]);

  return (
    <div
      ref={ref}
      className="cn-conn-popup"
      style={{ left: x, top: y }}
    >
      <span className="cn-conn-popup__title">{t('compose.connections')}</span>
      <div className="cn-conn-popup__divider" />

      <span className="cn-conn-popup__label">{t("compose.connection_type", "TYPE")}</span>
      {CONNECTION_TYPES.map(({ id, label }) => (
        <button
          key={id}
          className={`cn-conn-popup__btn${(connection.conn_type || 'flow') === id ? ' cn-conn-popup__btn--active' : ''}`}
          onClick={() => handleTypeChange(id)}
        >
          <div className={`cn-conn-popup__type-dot cn-conn-popup__type-dot--${id}`} />
          <span>{label}</span>
        </button>
      ))}

      <div className="cn-conn-popup__divider" />

      {showLabelInput ? (
        <div style={{ padding: '4px' }}>
          <input
            style={{
              width: '100%',
              background: 'var(--bg-editor)',
              border: 'var(--border-width) solid var(--accent-1)',
              color: 'var(--text-main)',
              fontFamily: 'var(--font-data)',
              fontSize: 'var(--fs-micro)',
              padding: '4px 6px',
              outline: 'none',
            }}
            value={labelDraft}
            onChange={(e) => setLabelDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleLabelSave();
              if (e.key === 'Escape') setShowLabelInput(false);
            }}
            placeholder={t('actions.label')}
            autoFocus
          />
        </div>
      ) : (
        <button className="cn-conn-popup__btn" onClick={() => setShowLabelInput(true)}>
          <IconTag size={12} />
          <span>{connection.label || t('actions.new')}</span>
        </button>
      )}

      <div className="cn-conn-popup__divider" />

      <button className="cn-conn-popup__btn cn-conn-popup__btn--danger" onClick={handleDelete}>
        <IconDelete size={12} />
        <span>{t('compose.delete_connection')}</span>
      </button>
    </div>
  );
}
