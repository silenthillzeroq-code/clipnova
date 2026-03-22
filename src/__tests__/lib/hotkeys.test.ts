import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HOTKEY_CONFIG,
  bindingDisplay,
  captureHotkeyFromEvent,
  ensureHotkeyConfig,
  hotkeyConflicts,
} from '../../lib/hotkeys';
import type { HotkeyConfig } from '../../lib/types';

describe('hotkeys helpers', () => {
  it('fills missing actions from defaults', () => {
    const partial = {
      bindings: {
        open_settings: { enabled: true, modifiers: ['Ctrl', 'Shift'], key: 'Comma' },
      },
    } as unknown as HotkeyConfig;

    const config = ensureHotkeyConfig(partial);

    expect(config.bindings.open_settings.key).toBe('Comma');
    expect(config.bindings.show_quickpaste.key).toBe(DEFAULT_HOTKEY_CONFIG.bindings.show_quickpaste.key);
    expect(config.bindings.toggle_main_window.enabled).toBe(true);
    expect(config.bindings.open_settings_ai.key).toBeNull();
    expect(config.bindings.paste_stack_cancel.enabled).toBe(false);
  });

  it('detects conflicts between assigned actions', () => {
    const config = ensureHotkeyConfig(DEFAULT_HOTKEY_CONFIG);
    config.bindings.open_search = {
      enabled: true,
      modifiers: ['Alt'],
      key: 'KeyV',
    };

    const conflicts = hotkeyConflicts(config);

    expect(Object.keys(conflicts)).toContain('Alt+KeyV');
    expect(conflicts['Alt+KeyV']).toContain('show_quickpaste');
    expect(conflicts['Alt+KeyV']).toContain('open_search');
  });

  it('formats Meta as Win for display', () => {
    const text = bindingDisplay(
      {
        enabled: true,
        modifiers: ['Meta', 'Shift'],
        key: 'KeyK',
      },
      'NOT SET',
    );

    expect(text).toBe('Shift+Win+K');
  });

  it('captures shortcuts from keyboard events', () => {
    const event = new KeyboardEvent('keydown', {
      code: 'KeyK',
      key: 'k',
      ctrlKey: true,
      shiftKey: true,
    });

    expect(captureHotkeyFromEvent(event)).toEqual({
      enabled: true,
      modifiers: ['Ctrl', 'Shift'],
      key: 'KeyK',
    });
  });

  it('clears capture with Backspace and cancels with Escape', () => {
    const clearEvent = new KeyboardEvent('keydown', {
      code: 'Backspace',
      key: 'Backspace',
    });
    const cancelEvent = new KeyboardEvent('keydown', {
      code: 'Escape',
      key: 'Escape',
    });

    expect(captureHotkeyFromEvent(clearEvent)).toBe('clear');
    expect(captureHotkeyFromEvent(cancelEvent)).toBe('cancel');
  });
});
