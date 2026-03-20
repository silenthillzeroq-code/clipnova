import { openUrl } from '@tauri-apps/plugin-opener';

export function normalizeExternalUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}

export async function openExternalUrl(value: string): Promise<boolean> {
  const normalized = normalizeExternalUrl(value);
  if (!normalized) return false;

  try {
    await openUrl(normalized);
    return true;
  } catch (error) {
    console.error('[openExternalUrl] plugin-opener failed:', error);
  }

  try {
    return window.open(normalized, '_blank', 'noopener,noreferrer') !== null;
  } catch (error) {
    console.error('[openExternalUrl] window.open fallback failed:', error);
    return false;
  }
}
