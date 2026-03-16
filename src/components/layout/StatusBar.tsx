import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  BarChart3,
  Upload,
  Settings,
  Wrench,
  FolderPlus,
  Search,
  Trash2,
  Download,
} from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import type { SectionId } from '../../lib/types';
import './StatusBar.css';

interface StatusBarProps {
  activeSection: SectionId | null;
  onActivateSection: (id: SectionId) => void;
  panelLeftVisible: boolean;
  onTogglePanelLeft: () => void;
}

export function StatusBar({
  activeSection,
  onActivateSection,
  panelLeftVisible: _panelLeftVisible,
  onTogglePanelLeft,
}: StatusBarProps) {
  const { t } = useTranslation();
  const [showActions, setShowActions] = useState(false);

  // ── Buffer actions ──────────────────────────
  const handleCreateCollection = useCallback(async () => {
    try {
      const name = prompt('Collection name:');
      if (!name) return;
      await invoke('create_collection', { name });
    } catch (e) {
      console.error('[StatusBar] create_collection failed:', e);
    }
    setShowActions(false);
  }, []);

  const handleFindDuplicates = useCallback(async () => {
    try {
      const dupes = await invoke<unknown[]>('find_duplicates');
      alert(`Found ${dupes.length} duplicates`);
    } catch (e) {
      console.error('[StatusBar] find_duplicates failed:', e);
    }
    setShowActions(false);
  }, []);

  const handleCleanup = useCallback(async () => {
    try {
      const days = prompt('Delete clips older than (days):', '30');
      if (!days) return;
      const count = await invoke<number>('cleanup_old_clips', { days: parseInt(days, 10) });
      alert(`Cleaned up ${count} clips`);
    } catch (e) {
      console.error('[StatusBar] cleanup_old_clips failed:', e);
    }
    setShowActions(false);
  }, []);

  const handleImport = useCallback(async () => {
    try {
      const count = await invoke<number>('import_clips_json');
      alert(`Imported ${count} clips`);
    } catch (e) {
      console.error('[StatusBar] import_clips_json failed:', e);
    }
    setShowActions(false);
  }, []);

  const handleExportJson = useCallback(async () => {
    try {
      await invoke('export_clips_json');
    } catch (e) {
      console.error('[StatusBar] export_clips_json failed:', e);
    }
    setShowActions(false);
  }, []);

  const handleExportCsv = useCallback(async () => {
    try {
      await invoke('export_clips_csv');
    } catch (e) {
      console.error('[StatusBar] export_clips_csv failed:', e);
    }
    setShowActions(false);
  }, []);

  // ── Actions popup ───────────────────────────
  const actionsPopup = showActions
    ? createPortal(
        <>
          <div
            className="cn-statusbar__actions-backdrop"
            onClick={() => setShowActions(false)}
          />
          <div className="cn-statusbar__actions-popup">
            <span className="cn-statusbar__actions-title">BUFFER ACTIONS</span>
            <div className="cn-statusbar__actions-divider" />
            <button className="cn-statusbar__actions-btn" onClick={handleCreateCollection}>
              <FolderPlus size={13} />
              <span>+ COLLECTION</span>
            </button>
            <button className="cn-statusbar__actions-btn" onClick={handleFindDuplicates}>
              <Search size={13} />
              <span>FIND DUPLICATES</span>
            </button>
            <div className="cn-statusbar__actions-divider" />
            <button className="cn-statusbar__actions-btn" onClick={handleImport}>
              <Download size={13} />
              <span>IMPORT JSON</span>
            </button>
            <button className="cn-statusbar__actions-btn" onClick={handleExportJson}>
              <Upload size={13} />
              <span>EXPORT JSON</span>
            </button>
            <button className="cn-statusbar__actions-btn" onClick={handleExportCsv}>
              <Upload size={13} />
              <span>EXPORT CSV</span>
            </button>
            <div className="cn-statusbar__actions-divider" />
            <button className="cn-statusbar__actions-btn cn-statusbar__actions-btn--danger" onClick={handleCleanup}>
              <Trash2 size={13} />
              <span>CLEANUP OLD</span>
            </button>
          </div>
        </>,
        document.body,
      )
    : null;

  return (
    <footer className="cn-statusbar">
      {/* ── LEFT ZONE ────────────────────────── */}
      <div className="cn-statusbar__left">
        <button className="cn-statusbar__btn" onClick={onTogglePanelLeft}>
          <ChevronLeft size={12} />
          <span>{t('panels.buffer')}</span>
        </button>
        <button
          className={`cn-statusbar__btn${showActions ? ' cn-statusbar__btn--active' : ''}`}
          onClick={() => setShowActions(!showActions)}
        >
          <Wrench size={12} />
        </button>
      </div>

      {/* ── CENTER ZONE — Metrics ────────────── */}
      <div className="cn-statusbar__center">
        <span className="cn-statusbar__metric">{t('status.sync_ok')}</span>
        <span className="cn-statusbar__metric">
          <span className="cn-statusbar__theme-swatch">
            <span
              className="cn-statusbar__theme-dot"
              style={{ background: 'var(--border)' }}
            />
            <span
              className="cn-statusbar__theme-dot"
              style={{ background: 'var(--accent-1)' }}
            />
          </span>
        </span>
      </div>

      {/* ── RIGHT ZONE — Stats, Export, Settings ── */}
      <div className="cn-statusbar__right">
        <button
          className={`cn-statusbar__btn${activeSection === 'stats' ? ' cn-statusbar__btn--active' : ''}`}
          onClick={() => onActivateSection('stats')}
        >
          <BarChart3 size={12} />
          <span>{t('sections.stats')}</span>
          <ChevronRight size={10} />
        </button>
        <button className="cn-statusbar__btn" onClick={handleExportJson}>
          <Upload size={12} />
          <span>{t('actions.export')}</span>
          <ChevronRight size={10} />
        </button>
        <button
          className={`cn-statusbar__btn${activeSection === 'settings' ? ' cn-statusbar__btn--active' : ''}`}
          onClick={() => onActivateSection('settings')}
        >
          <Settings size={12} />
          <ChevronRight size={10} />
        </button>
      </div>

      {actionsPopup}
    </footer>
  );
}
