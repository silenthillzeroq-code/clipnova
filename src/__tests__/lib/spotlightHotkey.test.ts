import { describe, expect, it } from 'vitest';

import { isFindShortcut, shouldRouteCtrlFToSpotlight } from '../../lib/spotlightHotkey';

describe('spotlightHotkey', () => {
  it('detects plain Ctrl+F / Cmd+F only', () => {
    expect(isFindShortcut({ ctrlKey: true, metaKey: false, key: 'f' })).toBe(true);
    expect(isFindShortcut({ ctrlKey: false, metaKey: true, key: 'F' })).toBe(true);
    expect(isFindShortcut({ ctrlKey: true, metaKey: false, altKey: true, key: 'f' })).toBe(false);
    expect(isFindShortcut({ ctrlKey: true, metaKey: false, shiftKey: true, key: 'f' })).toBe(false);
    expect(isFindShortcut({ ctrlKey: true, metaKey: false, key: 'g' })).toBe(false);
  });

  it('routes Ctrl+F to Spotlight outside note and compose editors', () => {
    expect(shouldRouteCtrlFToSpotlight(null)).toBe(true);
    expect(shouldRouteCtrlFToSpotlight('settings')).toBe(true);
    expect(shouldRouteCtrlFToSpotlight('notes')).toBe(false);
    expect(shouldRouteCtrlFToSpotlight('compose')).toBe(false);
  });
});
