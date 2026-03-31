import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { emit } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import {
  Activity,
  ClipboardList,
  Copy,
  Power,
  Search,
  Settings2,
  Trash2,
  Zap,
} from 'lucide-react';

import type { Clip } from '../../lib/types';
import { useAppDialogs } from '../common/AppDialogs';
import './TrayHub.css';

const RECENT_LIMIT = 6;

type TrayTarget = 'spotlight' | 'settings';

interface QuickAction {
  id: 'open' | 'quickpaste' | 'spotlight' | 'settings';
  label: string;
  icon: typeof Zap;
  onClick: () => Promise<void>;
}

function normalizePreview(content: string): string {
  const cleaned = content.replace(/\s+/g, ' ').trim();
  if (!cleaned) return '...';
  return cleaned.length > 96 ? `${cleaned.slice(0, 96)}...` : cleaned;
}

function formatClipTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export function TrayHub() {
  const { t } = useTranslation();
  const { showAlert, showConfirm } = useAppDialogs();
  const [recentClips, setRecentClips] = useState<Clip[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [monitoringEnabled, setMonitoringEnabled] = useState(true);
  const windowRef = useMemo(() => getCurrentWebviewWindow(), []);

  const refreshData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [clips, monitoring] = await Promise.all([
        invoke<Clip[]>('get_clips', { limit: RECENT_LIMIT }),
        invoke<boolean>('get_monitoring_status'),
      ]);
      setRecentClips(clips);
      setMonitoringEnabled(monitoring);
    } catch (error) {
      console.error('[TrayHub] failed to load data:', error);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshData();

    const onEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        void windowRef.hide();
      }
    };
    const onVisibleRefresh = () => {
      if (document.visibilityState === 'visible') {
        void refreshData();
      }
    };

    window.addEventListener('keydown', onEsc);
    window.addEventListener('focus', onVisibleRefresh);
    document.addEventListener('visibilitychange', onVisibleRefresh);

    return () => {
      window.removeEventListener('keydown', onEsc);
      window.removeEventListener('focus', onVisibleRefresh);
      document.removeEventListener('visibilitychange', onVisibleRefresh);
    };
  }, [refreshData, windowRef]);

  const openTarget = useCallback(async (target: TrayTarget) => {
    await invoke('show_main_window_target', { target });
  }, []);

  const openApp = useCallback(async () => {
    await invoke('show_main_window');
  }, []);

  const openQuickPaste = useCallback(async () => {
    await invoke('show_quickpaste_window');
  }, []);

  const handleToggleMonitoring = useCallback(async () => {
    try {
      const nextValue = await invoke<boolean>('toggle_monitoring');
      setMonitoringEnabled(nextValue);
    } catch (error) {
      console.error('[TrayHub] toggle_monitoring failed:', error);
      await showAlert({
        title: t('tray.monitoring'),
        message: t('tray.monitoring_toggle_failed', 'Could not change monitoring state.'),
      });
    }
  }, [showAlert, t]);

  const handleCopyClip = useCallback(async (clipId: string) => {
    try {
      await invoke('copy_clip_to_clipboard', { id: clipId });
      await windowRef.hide();
    } catch (error) {
      console.error('[TrayHub] copy_clip_to_clipboard failed:', error);
      await showAlert({
        title: t('actions.copy'),
        message: t('tray.copy_failed', 'Could not copy this clip from the tray.'),
      });
    }
  }, [showAlert, t, windowRef]);

  const handleClearHistory = useCallback(async () => {
    const confirmed = await showConfirm({
      title: t('tray.clear_history'),
      message: t('dialogs.confirm_delete_all', 'Delete ALL clips? This cannot be undone.'),
      confirmLabel: t('tray.clear_history'),
      dangerous: true,
    });
    if (!confirmed) return;

    try {
      await invoke('clear_history', {});
      await emit('clips-cleared');
      await refreshData();
    } catch (error) {
      console.error('[TrayHub] clear_history failed:', error);
      await showAlert({
        title: t('tray.clear_history'),
        message: t('tray.clear_failed', 'Could not clear clip history.'),
      });
    }
  }, [refreshData, showAlert, showConfirm, t]);

  const handleQuit = useCallback(async () => {
    await invoke('quit_app');
  }, []);

  const quickActions = useMemo<QuickAction[]>(() => [
    {
      id: 'open',
      label: t('tray.open_app'),
      icon: Zap,
      onClick: openApp,
    },
    {
      id: 'quickpaste',
      label: t('tray.quick_paste'),
      icon: ClipboardList,
      onClick: openQuickPaste,
    },
    {
      id: 'spotlight',
      label: t('tray.spotlight'),
      icon: Search,
      onClick: async () => openTarget('spotlight'),
    },
    {
      id: 'settings',
      label: t('tray.settings'),
      icon: Settings2,
      onClick: async () => openTarget('settings'),
    },
  ], [openApp, openQuickPaste, openTarget, t]);

  const typeLabel = useCallback((clip: Clip) => {
    switch (clip.content_type) {
      case 'text':
        return t('clip_types.text');
      case 'code':
        return t('clip_types.code');
      case 'link':
        return t('clip_types.link');
      case 'image':
        return t('clip_types.image');
      case 'file':
        return t('clip_types.file');
    }
    return t('clip_types.text');
  }, [t]);

  return (
    <div className="cn-tray-hub">
      <header className="cn-tray-hub__header">
        <div className="cn-tray-hub__brand">
          <span className="cn-tray-hub__title">{t('tray.title', 'TRAY HUB')}</span>
          <span className="cn-tray-hub__subtitle">{t('tray.subtitle', 'RIGHT-CLICK CONTROL CENTER')}</span>
        </div>
      </header>

      <section className="cn-tray-hub__section cn-tray-hub__section--actions">
        <div className="cn-tray-hub__grid">
          {quickActions.map((action) => {
            const Icon = action.icon;
            return (
              <button
                key={action.id}
                className="cn-tray-hub__action"
                onClick={() => void action.onClick()}
              >
                <Icon size={16} strokeWidth={2.2} />
                <span>{action.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="cn-tray-hub__section">
        <div className="cn-tray-hub__row">
          <div className="cn-tray-hub__row-meta">
            <Activity size={15} strokeWidth={2.2} />
            <div className="cn-tray-hub__row-copy">
              <span className="cn-tray-hub__row-title">{t('tray.monitoring')}</span>
              <span className="cn-tray-hub__row-subtitle">
                {monitoringEnabled ? t('tray.monitoring_on', 'Clipboard monitoring is active.') : t('tray.monitoring_off', 'Clipboard monitoring is paused.')}
              </span>
            </div>
          </div>
          <button
            className={`cn-tray-hub__toggle${monitoringEnabled ? ' cn-tray-hub__toggle--on' : ''}`}
            onClick={() => void handleToggleMonitoring()}
          >
            {monitoringEnabled ? t('common.on', 'ON') : t('common.off', 'OFF')}
          </button>
        </div>
      </section>

      <section className="cn-tray-hub__section cn-tray-hub__section--recent">
        <div className="cn-tray-hub__section-header">
          <span className="cn-tray-hub__section-title">{t('tray.recent_clips')}</span>
          <span className="cn-tray-hub__section-hint">{t('tray.recent_hint', 'CLICK TO COPY')}</span>
        </div>

        <div className="cn-tray-hub__recent-list">
          {isLoading ? (
            <div className="cn-tray-hub__empty">{t('status.loading', 'LOADING...')}</div>
          ) : recentClips.length === 0 ? (
            <div className="cn-tray-hub__empty">{t('tray.no_recent', 'NO RECENT CLIPS')}</div>
          ) : (
            recentClips.map((clip) => (
              <button
                key={clip.id}
                className="cn-tray-hub__clip"
                onClick={() => void handleCopyClip(clip.id)}
              >
                <div className="cn-tray-hub__clip-head">
                  <span className={`cn-tray-hub__badge cn-tray-hub__badge--${clip.content_type}`}>{typeLabel(clip)}</span>
                  <span className="cn-tray-hub__clip-app">{(clip.source_app ?? 'CLIPNOVA').toUpperCase()}</span>
                  <span className="cn-tray-hub__clip-time">{formatClipTime(clip.created_at)}</span>
                </div>
                <div className="cn-tray-hub__clip-body">{normalizePreview(clip.content ?? '')}</div>
                <div className="cn-tray-hub__clip-foot">
                  <span className="cn-tray-hub__clip-id">{clip.id.slice(0, 8).toUpperCase()}</span>
                  <span className="cn-tray-hub__clip-copy">
                    <Copy size={12} strokeWidth={2.2} />
                    <span>{t('actions.copy')}</span>
                  </span>
                </div>
              </button>
            ))
          )}
        </div>
      </section>

      <footer className="cn-tray-hub__footer">
        <button className="cn-tray-hub__footer-btn cn-tray-hub__footer-btn--danger" onClick={() => void handleClearHistory()}>
          <Trash2 size={15} strokeWidth={2.2} />
          <span>{t('tray.clear_history')}</span>
        </button>
        <button className="cn-tray-hub__footer-btn" onClick={() => void handleQuit()}>
          <Power size={15} strokeWidth={2.2} />
          <span>{t('tray.quit')}</span>
        </button>
      </footer>
    </div>
  );
}
