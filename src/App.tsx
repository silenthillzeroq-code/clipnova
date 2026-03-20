import { useEffect, useState } from 'react';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { invoke } from '@tauri-apps/api/core';
import { Layout } from './components/layout/Layout';
import { QuickPaste } from './components/quickpaste/QuickPaste';
import { StackIndicator } from './components/quickpaste/StackIndicator';
import { TrayHub } from './components/tray/TrayHub';
import { AppDialogsProvider } from './components/common/AppDialogs';
import { DragGhost } from './components/common/DragGhost';
import { WelcomeScreen } from './components/common/WelcomeScreen';
import { ContextualTip } from './components/common/ContextualTip';
import i18n from './i18n';

export default function App() {
  const [windowLabel, setWindowLabel] = useState<string | null>(null);

  useEffect(() => {
    // Apply saved theme + locale on mount
    const savedTheme = localStorage.getItem('clipnova_theme') || 'dark-default';
    document.documentElement.setAttribute('data-theme', savedTheme);
    const savedLocale = localStorage.getItem('clipnova_locale');
    if (savedLocale && savedLocale !== i18n.language) {
      i18n.changeLanguage(savedLocale);
    }

    // Check for Bootstrapper Setup Config via Recent Clips
    const checkBootstrapperConfig = async () => {
      try {
        const clips: any[] = await invoke('get_clips', { limit: 5 });
        const setupClip = clips.find(c => c.content?.startsWith('CLIPNOVA_SETUP:'));
        if (setupClip) {
          const parts = setupClip.content.split(':');
          if (parts.length === 3) {
            const [, locale, theme] = parts;
            localStorage.setItem('clipnova_locale', locale);
            localStorage.setItem('clipnova_theme', theme);
            i18n.changeLanguage(locale);
            document.documentElement.setAttribute('data-theme', theme);

            // Clean up the setup clip so the user doesn't see it
            await invoke('delete_clip', { id: setupClip.id });
          }
        }
      } catch (err) {
        console.error("Setup check failed", err);
      }
    };
    checkBootstrapperConfig();

    // Re-sync theme + locale whenever this window becomes visible
    // (QuickPaste is a separate Tauri window that may miss changes)
    const syncOnVisible = () => {
      if (document.visibilityState === 'visible') {
        const theme = localStorage.getItem('clipnova_theme') || 'dark-default';
        document.documentElement.setAttribute('data-theme', theme);
        const locale = localStorage.getItem('clipnova_locale');
        if (locale && locale !== i18n.language) {
          i18n.changeLanguage(locale);
        }
      }
    };
    document.addEventListener('visibilitychange', syncOnVisible);

    // Disable default browser/Tauri context menu globally
    const blockCtx = (e: MouseEvent) => e.preventDefault();
    document.addEventListener('contextmenu', blockCtx);

    // Detect which window we are in
    try {
      const win = getCurrentWebviewWindow();
      setWindowLabel(win.label);
    } catch {
      setWindowLabel('main');
    }

    return () => {
      document.removeEventListener('visibilitychange', syncOnVisible);
      document.removeEventListener('contextmenu', blockCtx);
    };
  }, []);

  // Wait for window detection
  if (windowLabel === null) return null;

  if (windowLabel === 'stack-indicator') {
    return <StackIndicator />;
  }

  if (windowLabel === 'quickpaste') {
    return (
      <AppDialogsProvider>
        <QuickPaste />
      </AppDialogsProvider>
    );
  }

  if (windowLabel === 'tray-hub') {
    return (
      <AppDialogsProvider>
        <TrayHub />
      </AppDialogsProvider>
    );
  }

  return (
    <AppDialogsProvider>
      <div>
        <WelcomeScreen />
        <Layout />
        <DragGhost />
        <ContextualTip />
      </div>
    </AppDialogsProvider>
  );
}
