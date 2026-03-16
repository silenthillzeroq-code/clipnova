import { useEffect, useState } from 'react';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { Layout } from './components/layout/Layout';
import { QuickPaste } from './components/quickpaste/QuickPaste';
import { DragGhost } from './components/common/DragGhost';

export default function App() {
  const [isQuickPaste, setIsQuickPaste] = useState<boolean | null>(null);

  useEffect(() => {
    const savedTheme = localStorage.getItem('clipnova_theme') || 'dark-default';
    document.documentElement.setAttribute('data-theme', savedTheme);

    // Disable default browser/Tauri context menu globally
    const blockCtx = (e: MouseEvent) => e.preventDefault();
    document.addEventListener('contextmenu', blockCtx);

    // Detect which window we are in
    try {
      const win = getCurrentWebviewWindow();
      setIsQuickPaste(win.label === 'quickpaste');
    } catch {
      setIsQuickPaste(false);
    }

    return () => document.removeEventListener('contextmenu', blockCtx);
  }, []);

  // Wait for window detection
  if (isQuickPaste === null) return null;

  if (isQuickPaste) {
    return <QuickPaste />;
  }

  return (
    <div>
      <Layout />
      <DragGhost />
    </div>
  );
}
