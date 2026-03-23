import type { SectionId } from './types';

interface FindShortcutEvent {
  ctrlKey: boolean;
  metaKey: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  key: string;
}

export function isFindShortcut(event: FindShortcutEvent): boolean {
  if (event.altKey || event.shiftKey) {
    return false;
  }

  return (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f';
}

export function shouldRouteCtrlFToSpotlight(activeSection: SectionId | null): boolean {
  return activeSection !== 'notes' && activeSection !== 'compose';
}
