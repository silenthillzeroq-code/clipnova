import { useEffect } from 'react';
import { listen } from '@tauri-apps/api/event';
import type { Clip } from './types';
import { useClipStore } from '../store/clipStore';

export function useClipEvents() {
  const prependClip = useClipStore((s) => s.prependClip);
  const updateClipInList = useClipStore((s) => s.updateClipInList);

  useEffect(() => {
    const unlisten: (() => void)[] = [];

    (async () => {
      try {
        unlisten.push(
          await listen<Clip>('clip:new', (event) => {
            prependClip(event.payload);
          }),
        );
        unlisten.push(
          await listen<Clip>('clip:updated', (event) => {
            updateClipInList(event.payload);
          }),
        );
        unlisten.push(
          await listen('clip:url-attached', () => {
            // Reload handled by clip:updated
          }),
        );
        unlisten.push(
          await listen('clip:saved-from-extension', () => {
            // New clip already handled by clip:new
          }),
        );
      } catch (error) {
        console.error('[useClipEvents] Failed to register listeners:', error);
      }
    })();

    return () => {
      unlisten.forEach((fn) => fn());
    };
  }, [prependClip, updateClipInList]);
}
