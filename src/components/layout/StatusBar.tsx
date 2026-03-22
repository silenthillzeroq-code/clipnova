import { useState, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { createPortal } from 'react-dom';
import {
  IconChevronLeft, IconChevronRight, IconStats,
  IconUpload, IconSettings, IconTools, IconCollectionAdd,
  IconSearch, IconDelete, IconDownload,
} from '../common/BrutalIcons';
import { invoke } from '@tauri-apps/api/core';
import type { Clip, SectionId } from '../../lib/types';
import { useCollectionStore } from '../../store/collectionStore';
import { useClipStore } from '../../store/clipStore';
import { useAppDialogs } from '../common/AppDialogs';
import { PanelHelp } from '../common/PanelHelp';
import './StatusBar.css';

interface StatusBarProps {
  activeSection: SectionId | null;
  onActivateSection: (id: SectionId) => void;
  panelLeftVisible: boolean;
  onTogglePanelLeft: () => void;
  clipCount?: number;
  activeClip?: Clip | null;
}

export function StatusBar({
  activeSection,
  onActivateSection,
  panelLeftVisible: _panelLeftVisible,
  onTogglePanelLeft,
  clipCount = 0,
  activeClip = null,
}: StatusBarProps) {
  const { t } = useTranslation();
  const { showAlert, showPrompt, showConfirm } = useAppDialogs();
  const [showActions, setShowActions] = useState(false);
  const createCollection = useCollectionStore((s) => s.createCollection);

  // ── Buffer actions ──────────────────────────
  const handleCreateCollection = useCallback(async () => {
    setShowActions(false);
    try {
      const name = await showPrompt({
        title: t('actions.create_collection', 'CREATE COLLECTION'),
        message: t('dialogs.collection_name', 'Collection name:'),
        placeholder: t('dialogs.collection_name', 'Collection name:'),
        confirmLabel: t('actions.create_collection', 'CREATE COLLECTION'),
      });
      if (!name) return;
      await createCollection(name);
    } catch (e) {
      console.error('[StatusBar] create_collection failed:', e);
    }
  }, [createCollection, showPrompt, t]);

  const handleFindDuplicates = useCallback(async () => {
    setShowActions(false);
    try {
      const dupes = await invoke<unknown[]>('find_duplicates');
      await showAlert({
        title: t('actions.find_duplicates', 'FIND DUPLICATES'),
        message: t('messages.found_duplicates', {
          count: dupes.length,
          defaultValue: `Found ${dupes.length} duplicates`,
        }),
      });
    } catch (e) {
      console.error('[StatusBar] find_duplicates failed:', e);
    }
  }, [showAlert, t]);

  const handleCleanup = useCallback(async () => {
    setShowActions(false);
    try {
      const days = await showPrompt({
        title: t('actions.cleanup_old', 'CLEANUP OLD'),
        message: t('dialogs.delete_clips_older_than', 'Delete clips older than (days):'),
        defaultValue: '30',
        inputType: 'number',
        inputMode: 'numeric',
        confirmLabel: t('actions.cleanup_old', 'CLEANUP OLD'),
        validate: (value) => {
          const parsed = Number.parseInt(value, 10);
          return Number.isInteger(parsed) && parsed > 0;
        },
      });
      if (!days) return;
      const count = await invoke<number>('cleanup_old_clips', { days: parseInt(days, 10) });
      useClipStore.getState().loadClips();
      await showAlert({
        title: t('actions.cleanup_old', 'CLEANUP OLD'),
        message: t('messages.cleaned_up_clips', {
          count,
          defaultValue: `Cleaned up ${count} clips`,
        }),
      });
    } catch (e) {
      console.error('[StatusBar] cleanup_old_clips failed:', e);
    }
  }, [showAlert, showPrompt, t]);

  const handleImport = useCallback(async () => {
    try {
      const count = await invoke<number>('import_clips_json');
      await showAlert({
        title: t('actions.import_json', 'IMPORT JSON'),
        message: t('messages.imported_clips', {
          count,
          defaultValue: `Imported ${count} clips`,
        }),
      });
    } catch (e) {
      console.error('[StatusBar] import_clips_json failed:', e);
    }
    setShowActions(false);
  }, [showAlert, t]);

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

  // ── Contextual hints per section ──────────────
  const contextualHint = useMemo(() => {
    switch (activeSection) {
      case 'compose':
        return t('status.hint_compose', 'Tab BLOCKS · Ctrl+Z UNDO · Ctrl+S SAVE');
      case 'notes':
        return t('status.hint_notes', 'Ctrl+S SAVE · Ctrl+P PREVIEW · Ctrl+Shift+F FOCUS');
      case 'tools':
        return t('status.hint_tools', '↑↓ SELECT · Enter RUN · Tab SWITCH');
      case 'settings':
        return t('status.hint_settings', 'Tab SECTIONS');
      case 'stats':
        return t('status.hint_stats', 'ANALYTICS & INSIGHTS');
      case 'vault':
        return t('status.hint_vault', 'ENTER INSPECT · TYPE SEARCH · LOCK WHEN DONE');
      default:
        return t('status.hint_buffer', '↑↓ NAV · Enter COPY · Del REMOVE · Ctrl+F SEARCH');
    }
  }, [activeSection, t]);

  // ── Focus stats (chars / words / lines) for selected clip ──
  const focusStats = useMemo(() => {
    if (!activeClip || activeClip.content_type === 'image') return null;
    const content = activeClip.content || '';
    const chars = content.length;
    const words = content.trim() ? content.trim().split(/\s+/).length : 0;
    const lines = content.split('\n').length;
    return { chars, words, lines };
  }, [activeClip]);

  // ── Actions popup ───────────────────────────
  const actionsPopup = showActions
    ? createPortal(
      <>
        <div
          className="cn-statusbar__actions-backdrop"
          onClick={() => setShowActions(false)}
        />
        <div className="cn-statusbar__actions-popup">
          <span className="cn-statusbar__actions-title">{t('labels.buffer_actions')}</span>
          <div className="cn-statusbar__actions-divider" />
          <button className="cn-statusbar__actions-btn" onClick={handleCreateCollection}>
            <IconCollectionAdd size={13} />
            <span>{t('actions.create_collection', 'CREATE COLLECTION')}</span>
          </button>
          <button className="cn-statusbar__actions-btn" onClick={handleFindDuplicates}>
            <IconSearch size={13} />
            <span>{t('actions.find_duplicates')}</span>
          </button>
          <div className="cn-statusbar__actions-divider" />
          <button className="cn-statusbar__actions-btn" onClick={handleImport}>
            <IconDownload size={13} />
            <span>{t('actions.import_json')}</span>
          </button>
          <button className="cn-statusbar__actions-btn" onClick={handleExportJson}>
            <IconUpload size={13} />
            <span>{t('actions.export_json')}</span>
          </button>
          <button className="cn-statusbar__actions-btn" onClick={handleExportCsv}>
            <IconUpload size={13} />
            <span>{t('actions.export_csv')}</span>
          </button>
          <div className="cn-statusbar__actions-divider" />
          <button className="cn-statusbar__actions-btn cn-statusbar__actions-btn--danger" onClick={handleCleanup}>
            <IconDelete size={13} />
            <span>{t('actions.cleanup_old')}</span>
          </button>
          <button className="cn-statusbar__actions-btn cn-statusbar__actions-btn--danger" onClick={async () => {
            setShowActions(false);
            const confirmed = await showConfirm({
              title: t('actions.delete_all', 'DELETE ALL'),
              message: t('dialogs.confirm_delete_all', {
                defaultValue: 'Delete ALL clips? This cannot be undone.',
              }),
              confirmLabel: t('actions.delete_all', 'DELETE ALL'),
              dangerous: true,
            });
            if (!confirmed) return;
            try {
              await invoke('clear_history', {});
              useClipStore.getState().loadClips();
              await showAlert({
                title: t('actions.delete_all', 'DELETE ALL'),
                message: t('messages.all_clips_deleted', {
                  defaultValue: 'All clips have been deleted.',
                }),
              });
            } catch (e) {
              console.error('[StatusBar] clear_history failed:', e);
            }
          }}>
            <IconDelete size={13} />
            <span>{t('actions.delete_all', 'DELETE ALL')}</span>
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
          <IconChevronLeft size={12} />
          <span>{t('panels.buffer')}</span>
        </button>
        <button
          className={`cn-statusbar__btn${showActions ? ' cn-statusbar__btn--active' : ''}`}
          onClick={() => setShowActions(!showActions)}
        >
          <IconTools size={12} />
        </button>
        {/* Buffer clip count */}
        <span className="cn-statusbar__metric cn-statusbar__clip-count">
          {clipCount} {t('status.clips', 'CLIPS')}
        </span>
      </div>

      {/* ── CENTER ZONE — Contextual hints + focus stats ────────────── */}
      <div className="cn-statusbar__center">
        {focusStats ? (
          <span className="cn-statusbar__metric cn-statusbar__focus-stats">
            {focusStats.chars} {t('status.chars', 'CHARS')} · {focusStats.words} {t('status.words', 'WORDS')} · {focusStats.lines} {t('status.lines', 'LINES')}
          </span>
        ) : (
          <span className="cn-statusbar__metric cn-statusbar__hint">
            {contextualHint}
          </span>
        )}
        <PanelHelp section={activeSection || 'buffer'} />
      </div>

      {/* ── RIGHT ZONE — Stats, Export, Settings ── */}
      <div className="cn-statusbar__right">
        <button
          className={`cn-statusbar__btn${activeSection === 'stats' ? ' cn-statusbar__btn--active' : ''}`}
          onClick={() => onActivateSection('stats')}
        >
          <IconStats size={12} />
          <span>{t('sections.stats')}</span>
          <IconChevronRight size={10} />
        </button>
        <button className="cn-statusbar__btn" onClick={handleExportJson}>
          <IconUpload size={12} />
          <span>{t('actions.export')}</span>
          <IconChevronRight size={10} />
        </button>
        <button
          className={`cn-statusbar__btn${activeSection === 'settings' ? ' cn-statusbar__btn--active' : ''}`}
          onClick={() => onActivateSection('settings')}
        >
          <IconSettings size={12} />
          <IconChevronRight size={10} />
        </button>
      </div>

      {actionsPopup}
    </footer>
  );
}
