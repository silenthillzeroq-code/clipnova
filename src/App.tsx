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
import { ExtensionPairDialog } from './components/common/ExtensionPairDialog';
import { AiWelcomeWizard } from './components/settings/AiWelcomeWizard';
import i18n from './i18n';

export default function App() {
  const [windowLabel, setWindowLabel] = useState<string | null>(null);
  const [showAiWizard, setShowAiWizard] = useState(false);

  useEffect(() => {
    // Apply saved theme + locale on mount
    const savedTheme = localStorage.getItem('clipnova_theme') || 'dark-default';
    document.documentElement.setAttribute('data-theme', savedTheme);
    const savedLocale = localStorage.getItem('clipnova_locale');
    if (savedLocale && savedLocale !== i18n.language) {
      i18n.changeLanguage(savedLocale);
    }

    invoke('sync_extension_prefs', {
      themeId: savedTheme,
      locale: savedLocale || i18n.language || 'en',
    }).catch(() => { });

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

    // Suppress Win+V in WebView: Chromium intercepts Meta+V and may trigger
    // the system clipboard history panel even when our LL hook eats the keystroke.
    // Prevent default so only our keyboard hook's open_popup logic runs.
    const blockWinV = (e: KeyboardEvent) => {
      if (e.metaKey && e.key === 'v') {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    document.addEventListener('keydown', blockWinV, true);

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
      document.removeEventListener('keydown', blockWinV, true);
    };
  }, []);

  // Auto-show AI wizard on first launch (main window only)
  useEffect(() => {
    if (windowLabel === 'main' && !localStorage.getItem('clipnova_ai_wizard_completed')) {
      setShowAiWizard(true);
    }
  }, [windowLabel]);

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
        <ExtensionPairDialog />
        {showAiWizard && (
          <AiWelcomeWizard
            onComplete={() => setShowAiWizard(false)}
            onSkip={() => setShowAiWizard(false)}
          />
        )}
      </div>
    </AppDialogsProvider>
  );
}
