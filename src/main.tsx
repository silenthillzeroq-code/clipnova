import React from 'react';
import ReactDOM from 'react-dom/client';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';

/* ── Bundled fonts (all @fontsource — no CDN, works offline) ── */
// Sans-Serif
import '@fontsource/inter';
import '@fontsource/inter/cyrillic.css';
import '@fontsource/inter/cyrillic-ext.css';
import '@fontsource/roboto';
import '@fontsource/roboto/cyrillic.css';
import '@fontsource/roboto/cyrillic-ext.css';
import '@fontsource/open-sans';
import '@fontsource/open-sans/cyrillic.css';
import '@fontsource/open-sans/cyrillic-ext.css';
import '@fontsource/lato';
import '@fontsource/montserrat';
import '@fontsource/montserrat/cyrillic.css';
import '@fontsource/montserrat/cyrillic-ext.css';
import '@fontsource/poppins';
import '@fontsource/nunito';
import '@fontsource/nunito/cyrillic.css';
import '@fontsource/nunito/cyrillic-ext.css';
import '@fontsource/raleway';
import '@fontsource/raleway/cyrillic.css';
import '@fontsource/raleway/cyrillic-ext.css';
import '@fontsource/work-sans';
import '@fontsource/outfit';
// Serif
import '@fontsource/merriweather';
import '@fontsource/merriweather/cyrillic.css';
import '@fontsource/merriweather/cyrillic-ext.css';
import '@fontsource/playfair-display';
import '@fontsource/playfair-display/cyrillic.css';
import '@fontsource/lora';
import '@fontsource/lora/cyrillic.css';
import '@fontsource/lora/cyrillic-ext.css';
import '@fontsource/pt-serif';
import '@fontsource/pt-serif/cyrillic.css';
import '@fontsource/pt-serif/cyrillic-ext.css';
import '@fontsource/crimson-text';
import '@fontsource/libre-baskerville';
import '@fontsource/eb-garamond';
import '@fontsource/eb-garamond/cyrillic.css';
import '@fontsource/eb-garamond/cyrillic-ext.css';
import '@fontsource/cormorant';
import '@fontsource/cormorant/cyrillic.css';
import '@fontsource/cormorant/cyrillic-ext.css';
// Monospace
import '@fontsource/jetbrains-mono';
import '@fontsource/jetbrains-mono/cyrillic.css';
import '@fontsource/jetbrains-mono/cyrillic-ext.css';
import '@fontsource/fira-code';
import '@fontsource/fira-code/cyrillic.css';
import '@fontsource/fira-code/cyrillic-ext.css';
import '@fontsource/source-code-pro';
import '@fontsource/source-code-pro/cyrillic.css';
import '@fontsource/source-code-pro/cyrillic-ext.css';
import '@fontsource/ibm-plex-mono';
import '@fontsource/ibm-plex-mono/cyrillic.css';
import '@fontsource/ibm-plex-mono/cyrillic-ext.css';
import '@fontsource/space-mono';
import '@fontsource/ubuntu-mono';
import '@fontsource/ubuntu-mono/cyrillic.css';
import '@fontsource/ubuntu-mono/cyrillic-ext.css';
// Calligraphy
import '@fontsource/alex-brush';
import '@fontsource/allura';
import '@fontsource/pinyon-script';
import '@fontsource/tangerine';
import '@fontsource/marck-script';
import '@fontsource/marck-script/cyrillic.css';
import '@fontsource/rouge-script';
import '@fontsource/italianno';
import '@fontsource/petit-formal-script';
import '@fontsource/corinthia';
import '@fontsource/great-vibes';
import '@fontsource/great-vibes/cyrillic.css';
import '@fontsource/great-vibes/cyrillic-ext.css';
import '@fontsource/sacramento';
// Handwriting
import '@fontsource/caveat';
import '@fontsource/caveat/cyrillic.css';
import '@fontsource/caveat/cyrillic-ext.css';
import '@fontsource/dancing-script';
import '@fontsource/pacifico';
import '@fontsource/pacifico/cyrillic.css';
import '@fontsource/pacifico/cyrillic-ext.css';
import '@fontsource/satisfy';
import '@fontsource/kalam';
import '@fontsource/patrick-hand';
import '@fontsource/indie-flower';
import '@fontsource/shadows-into-light';
import '@fontsource/amatic-sc';
import '@fontsource/amatic-sc/cyrillic.css';
import '@fontsource/permanent-marker';
import '@fontsource/architects-daughter';
import '@fontsource/handlee';
import '@fontsource/gloria-hallelujah';
// Elegant
import '@fontsource/cinzel';
import '@fontsource/spectral';
import '@fontsource/spectral/cyrillic.css';
import '@fontsource/spectral/cyrillic-ext.css';
import '@fontsource/abril-fatface';
import '@fontsource/yeseva-one';
import '@fontsource/yeseva-one/cyrillic.css';
import '@fontsource/yeseva-one/cyrillic-ext.css';
import '@fontsource/poiret-one';
import '@fontsource/poiret-one/cyrillic.css';
import '@fontsource/didact-gothic';
import '@fontsource/didact-gothic/cyrillic.css';
import '@fontsource/didact-gothic/cyrillic-ext.css';
// Decorative
import '@fontsource/lobster';
import '@fontsource/lobster/cyrillic.css';
import '@fontsource/lobster/cyrillic-ext.css';
import '@fontsource/righteous';
import '@fontsource/comfortaa';
import '@fontsource/comfortaa/cyrillic.css';
import '@fontsource/comfortaa/cyrillic-ext.css';
import '@fontsource/bungee';
import '@fontsource/orbitron';
import '@fontsource/audiowide';
import '@fontsource/monoton';
// Terminal
import '@fontsource/vt323';
import '@fontsource/press-start-2p';
import '@fontsource/press-start-2p/cyrillic.css';
import '@fontsource/press-start-2p/cyrillic-ext.css';
import '@fontsource/share-tech-mono';

import { getCurrentWindow } from '@tauri-apps/api/window';

interface BootstrapperSetup {
  locale: string;
  theme: string;
}

function hideSplash() {
  const splash = document.getElementById('inline-splash');
  if (splash) {
    splash.classList.add('hidden');
    setTimeout(() => splash.remove(), 500);
  }
}

async function applyBootstrapperSetup() {
  const savedTheme = localStorage.getItem('clipnova_theme') || 'dark-default';
  const savedLocale = localStorage.getItem('clipnova_locale') || 'en';

  document.documentElement.setAttribute('data-theme', savedTheme);

  try {
    const setup = await invoke<BootstrapperSetup | null>('consume_bootstrapper_setup');
    if (!setup) {
      await invoke('sync_extension_prefs', { themeId: savedTheme, locale: savedLocale }).catch(() => {});
      return;
    }

    localStorage.setItem('clipnova_theme', setup.theme);
    localStorage.setItem('clipnova_locale', setup.locale);
    document.documentElement.setAttribute('data-theme', setup.theme);
    await invoke('sync_extension_prefs', { themeId: setup.theme, locale: setup.locale }).catch(() => {});
  } catch {
    await invoke('sync_extension_prefs', { themeId: savedTheme, locale: savedLocale }).catch(() => {});
  }
}

async function bootstrap() {
  try {
    await applyBootstrapperSetup();
  } catch { /* continue even if bootstrap setup fails */ }

  await import('./i18n');
  const { default: App } = await import('./App');

  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );

  hideSplash();

  const currentWindow = getCurrentWindow();
  const currentWebviewWindow = getCurrentWebviewWindow();
  const launchedByAutostart = await invoke<boolean>('was_launched_by_autostart').catch(() => false);
  const shouldStayHidden = currentWebviewWindow.label === 'main' && launchedByAutostart;

  if (!shouldStayHidden) {
    currentWindow.show().catch(() => {});
  }
}

void bootstrap();
