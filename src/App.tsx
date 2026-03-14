import { useState, useEffect, Suspense, lazy, useCallback } from 'react';
import { listen } from '@tauri-apps/api/event';
import { motion, AnimatePresence } from 'framer-motion';
import { Panel, Group, Separator } from 'react-resizable-panels';
import { TopBar, type NavTab, type MoreItem } from './components/layout/TopBar';
import { StatusBar } from './components/layout/StatusBar';
import { TerminalLog } from './components/layout/TerminalLog';
import { SettingsPanel } from './components/settings/SettingsPanel';
import { CommandPalette } from './components/command/CommandPalette';
import { MissionControl } from './views/MissionControl';
import { TimelineView } from './views/TimelineView';
import { ShortcutCheatsheet } from './components/ShortcutCheatsheet';
import { ClipDetailModal } from './components/clips/ClipDetailModal';
import { ToastContainer } from './components/toast/Toast';
import { SplashScreen } from './components/SplashScreen';
import { PinLock } from './components/PinLock';
import { QuickPaste } from './components/quickpaste/QuickPaste';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PreviewPanel } from './components/clips/PreviewPanel';
import { NotesView } from './views/NotesView';
import { Onboarding } from './components/onboarding/Onboarding';
import { useNotesStore } from './store/notesStore';
import { useThemeStore } from './store/themeStore';
import { setupClipListener, useClipStore } from './store/clipStore';
import { quickPaste } from './lib/tauri';
import type { Clip } from './lib/types';
import type { ViewId } from './components/layout/Sidebar';
import './components/ErrorBoundary.css';
import './App.css';

// Lazy-load non-critical views
const SearchView = lazy(() => import('./views/SearchView').then(m => ({ default: m.SearchView })));
const PinnedView = lazy(() => import('./views/PinnedView').then(m => ({ default: m.PinnedView })));
const AiInsightsView = lazy(() => import('./views/AiInsightsView').then(m => ({ default: m.AiInsightsView })));
const CollectionsView = lazy(() => import('./views/CollectionsView').then(m => ({ default: m.CollectionsView })));
const CalendarView = lazy(() => import('./views/CalendarView').then(m => ({ default: m.CalendarView })));
const SnippetsView = lazy(() => import('./views/SnippetsView').then(m => ({ default: m.SnippetsView })));
const StatsView = lazy(() => import('./views/StatsView').then(m => ({ default: m.StatsView })));
const WorkflowView = lazy(() => import('./views/WorkflowView').then(m => ({ default: m.WorkflowView })));
const ToolsView = lazy(() => import('./views/ToolsView').then(m => ({ default: m.ToolsView })));
const ComposeView = lazy(() => import('./views/ComposeView').then(m => ({ default: m.ComposeView })));
const ThemeStudioView = lazy(() => import('./views/ThemeStudioView').then(m => ({ default: m.ThemeStudioView })));
const TextExpanderView = lazy(() => import('./views/TextExpanderView').then(m => ({ default: m.TextExpanderView })));
const ImageToolsView = lazy(() => import('./views/ImageToolsView').then(m => ({ default: m.ImageToolsView })));

function ViewFallback() {
  return <div className="view-loading"><div className="view-loading__spinner" /></div>;
}

// Map NavTab to ViewId
function getViewForTab(tab: NavTab): ViewId {
  switch (tab) {
    case 'data-buffer': return 'mission-control';
    case 'toolkit': return 'tools';
    case 'metrics-ai': return 'stats';
    default: return 'mission-control';
  }
}

// Map MoreItem to ViewId
function getViewForMore(item: MoreItem): ViewId {
  switch (item) {
    case 'timeline': return 'timeline';
    case 'calendar': return 'calendar';
    case 'collections': return 'collections';
    case 'snippets': return 'snippets';
    default: return 'mission-control';
  }
}

// Views that show the split panel (clip list + preview)
const SPLIT_VIEWS = new Set<ViewId>(['mission-control']);

function ActiveView({ viewId, onClipSelect }: { viewId: ViewId; onClipSelect?: (clip: Clip | null) => void }) {
  const view = (() => {
    switch (viewId) {
      case 'mission-control': return <MissionControl onClipSelect={onClipSelect} />;
      case 'timeline': return <TimelineView />;
      case 'search': return <Suspense fallback={<ViewFallback />}><SearchView /></Suspense>;
      case 'pinned': return <Suspense fallback={<ViewFallback />}><PinnedView /></Suspense>;
      case 'collections': return <Suspense fallback={<ViewFallback />}><CollectionsView /></Suspense>;
      case 'snippets': return <Suspense fallback={<ViewFallback />}><SnippetsView /></Suspense>;
      case 'stats': return <Suspense fallback={<ViewFallback />}><StatsView /></Suspense>;
      case 'workflow': return <Suspense fallback={<ViewFallback />}><WorkflowView /></Suspense>;
      case 'calendar': return <Suspense fallback={<ViewFallback />}><CalendarView /></Suspense>;
      case 'tools': return <Suspense fallback={<ViewFallback />}><ToolsView /></Suspense>;
      case 'compose': return <Suspense fallback={<ViewFallback />}><ComposeView /></Suspense>;
      case 'theme-studio': return <Suspense fallback={<ViewFallback />}><ThemeStudioView /></Suspense>;
      case 'text-expander': return <Suspense fallback={<ViewFallback />}><TextExpanderView /></Suspense>;
      case 'image-tools': return <Suspense fallback={<ViewFallback />}><ImageToolsView /></Suspense>;
      case 'ai-insights': return <Suspense fallback={<ViewFallback />}><AiInsightsView /></Suspense>;
      default: return <MissionControl onClipSelect={onClipSelect} />;
    }
  })();
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={viewId}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.15 }}
        style={{ height: '100%' }}
      >
        <ErrorBoundary fallbackTitle={`Error in ${viewId}`}>{view}</ErrorBoundary>
      </motion.div>
    </AnimatePresence>
  );
}

export default function App() {
  // If this is the quick paste popup window, render only QuickPaste
  const windowLabel = (window as any).__TAURI_INTERNALS__?.metadata?.currentWindow?.label;
  if (windowLabel === 'quickpaste') {
    return <ErrorBoundary fallbackTitle="Quick Paste Error"><QuickPaste /></ErrorBoundary>;
  }

  const [activeView, setActiveView] = useState<ViewId>('mission-control');
  const [activeTab, setActiveTab] = useState<NavTab>('data-buffer');
  const [activeMore, setActiveMore] = useState<MoreItem | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsClosing, setSettingsClosing] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [appVisible, setAppVisible] = useState(true);
  const [appReady, setAppReady] = useState(false);
  const [locked, setLocked] = useState(true);
  const [onboardingDone, setOnboardingDone] = useState(() => localStorage.getItem('clipnova-onboarding-done') === '1');
  const [selectedClip, setSelectedClip] = useState<Clip | null>(null);
  const [terminalOpen, setTerminalOpen] = useState(false);
  const { currentTheme } = useThemeStore();

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', currentTheme.id);
  }, [currentTheme]);

  // Clipboard listener — always active, even when hidden
  useEffect(() => {
    setupClipListener();
    useClipStore.getState().fetchClips().finally(() => {
      // Hide splash after data loads
      setTimeout(() => {
        setAppReady(true);
        // Hide the inline HTML splash from index.html
        const inlineSplash = document.getElementById('inline-splash');
        if (inlineSplash) inlineSplash.classList.add('hidden');
      }, 600);
    });
    // Sync extension prefs on startup
    import('@tauri-apps/api/core').then(({ invoke }) => {
      const themeId = localStorage.getItem('clipnova-theme') ?? 'deep-space';
      const locale = localStorage.getItem('clipnova-locale') ?? 'ru';
      invoke('sync_extension_prefs', { themeId, locale }).catch(() => { });
      // Auto-cleanup based on auto-delete setting
      const autoDelete = localStorage.getItem('clipnova-auto-delete') || 'off';
      if (autoDelete !== 'off') {
        const daysMap: Record<string, number> = { '1d': 1, '7d': 7, '30d': 30, '90d': 90, '365d': 365 };
        const days = daysMap[autoDelete];
        if (days) {
          invoke('cleanup_old_clips', { days }).catch(() => { });
        }
      }
      // Auto-embed un-indexed clips for semantic search (delayed, non-blocking)
      setTimeout(() => {
        invoke('embed_clips').catch(() => { });
        invoke('expire_sensitive_clips', { maxAgeHours: 24 }).catch(() => { });
      }, 3000);
    });
  }, []);

  // Listen for Rust-emitted visibility events
  useEffect(() => {
    let u1: (() => void) | null = null;
    let u2: (() => void) | null = null;
    let u3: (() => void) | null = null;

    listen('app:hidden', () => {
      setAppVisible(false);
      document.documentElement.classList.add('app-hidden');
    }).then(fn => { u1 = fn; });

    listen('app:shown', () => {
      setAppVisible(true);
      document.documentElement.classList.remove('app-hidden');
    }).then(fn => { u2 = fn; });

    // Listen for edit-image event from QuickPaste → Rust → main window
    listen<{ clipId: string }>('edit-image', async (event) => {
      const { clipId } = event.payload;
      await useClipStore.getState().fetchClips();
      useClipStore.getState().setPendingEditImage(true);
      useClipStore.getState().setSelectedClipId(clipId);
    }).then(fn => { u3 = fn; });

    return () => { u1?.(); u2?.(); u3?.(); };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.code === 'Space') {
        e.preventDefault();
        setCommandOpen(prev => !prev);
      }
      if (e.ctrlKey && !e.altKey && !e.shiftKey && e.key >= '1' && e.key <= '9') {
        e.preventDefault();
        const index = parseInt(e.key) - 1;
        quickPaste(index).catch(console.error);
      }
    };
    const handleContextMenu = (e: MouseEvent) => { e.preventDefault(); };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('contextmenu', handleContextMenu);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('contextmenu', handleContextMenu);
    };
  }, []);

  const handleTabChange = useCallback((tab: NavTab) => {
    setActiveTab(tab);
    setActiveMore(null);
    setActiveView(getViewForTab(tab));
    setSelectedClip(null);
  }, []);

  const handleMoreChange = useCallback((item: MoreItem) => {
    setActiveMore(item);
    setActiveView(getViewForMore(item));
    setSelectedClip(null);
  }, []);

  const handleClipSelect = useCallback((clip: Clip | null) => {
    const { notesOpen: nOpen, activeNote: aN, setPendingInsertClip } = useNotesStore.getState();
    if (nOpen && aN && clip) {
      setPendingInsertClip(clip);
      return;
    }
    setSelectedClip(clip);
  }, []);

  // When hidden: render NOTHING — completely stop all rendering/compositing
  if (!appVisible) {
    return <div className="app app--hidden" />;
  }


  const notesOpen = useNotesStore(s => s.notesOpen);
  const showSplitPanel = SPLIT_VIEWS.has(activeView) || notesOpen;

  const handleSettingsClose = useCallback(() => {
    setSettingsClosing(true);
    setTimeout(() => {
      setSettingsOpen(false);
      setSettingsClosing(false);
    }, 200);
  }, []);

  const bodyClass = `app__body${settingsOpen ? ' app__body--settings-open' : ''}${settingsClosing ? ' app__body--settings-closing' : ''}`;

  return (
    <div className="app">
      <a href="#main-content" className="skip-link">Skip to content</a>
      <SplashScreen visible={!appReady} />
      {appReady && locked && <PinLock onUnlock={() => setLocked(false)} />}
      {appReady && !locked && !onboardingDone && <Onboarding onComplete={() => setOnboardingDone(true)} />}

      <TopBar
        currentView={activeView}
        onViewChange={(v) => setActiveView(v as ViewId)}
        onSettingsClick={() => setSettingsOpen(true)}
        onComposeClick={() => { setActiveView('compose'); setActiveMore(null); }}
        activeTab={activeTab}
        onTabChange={handleTabChange}
        activeMore={activeMore}
        onMoreChange={handleMoreChange}
      />

      <div className={bodyClass} id="main-content">
        {/* Panels always render, animated via CSS class */}
        {showSplitPanel ? (
          <div className="app__panels-wrap">
            <Group orientation="horizontal">
              <Panel defaultSize={42} minSize={25}>
                <main className="app__list-panel">
                  <ActiveView viewId={activeView} onClipSelect={handleClipSelect} />
                </main>
              </Panel>
              <Separator className="app__resize-handle" />
              <Panel defaultSize={58} minSize={30}>
                <aside className="app__preview-panel">
                  {notesOpen ? <NotesView /> : <PreviewPanel clip={selectedClip} />}
                </aside>
              </Panel>
            </Group>
          </div>
        ) : (
          <main className="app__content">
            <ActiveView viewId={activeView} />
          </main>
        )}

        {/* Settings overlays on top, panels split apart behind it */}
        {settingsOpen && (
          <div className={`app__settings-overlay${settingsClosing ? ' app__settings-overlay--closing' : ''}`}>
            <SettingsPanel isOpen={true} onClose={handleSettingsClose} inline={true} />
          </div>
        )}
      </div>

      <TerminalLog isOpen={terminalOpen} onClose={() => setTerminalOpen(false)} />
      <StatusBar onTerminalToggle={() => setTerminalOpen(prev => !prev)} />

      <CommandPalette isOpen={commandOpen} onClose={() => setCommandOpen(false)} />
      <ShortcutCheatsheet />
      <ClipDetailModal />
      <ToastContainer />
    </div>
  );
}
