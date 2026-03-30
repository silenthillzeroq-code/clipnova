import type { HotkeyActionId, HotkeyBinding, HotkeyConfig } from './types';

export interface HotkeyActionMeta {
  id: HotkeyActionId;
  group: 'window' | 'quickpaste' | 'sections' | 'settings' | 'system';
  labelKey: string;
  descriptionKey: string;
}

const MODIFIER_ORDER: Array<'Ctrl' | 'Shift' | 'Alt' | 'Meta'> = ['Ctrl', 'Shift', 'Alt', 'Meta'];
export const STACK_HOTKEY_ACTIONS: HotkeyActionId[] = [
  'paste_stack_next',
  'paste_stack_previous',
  'paste_stack_cancel',
  'paste_stack_resume',
  'paste_stack_restart',
  'paste_stack_dismiss',
];
const STACK_HOTKEY_ACTION_SET = new Set<HotkeyActionId>(STACK_HOTKEY_ACTIONS);

export const HOTKEY_ACTIONS: HotkeyActionMeta[] = [
  {
    id: 'toggle_main_window',
    group: 'window',
    labelKey: 'settings.hotkeys.actions.toggle_main_window.label',
    descriptionKey: 'settings.hotkeys.actions.toggle_main_window.description',
  },
  {
    id: 'open_home',
    group: 'window',
    labelKey: 'settings.hotkeys.actions.open_home.label',
    descriptionKey: 'settings.hotkeys.actions.open_home.description',
  },
  {
    id: 'open_search',
    group: 'window',
    labelKey: 'settings.hotkeys.actions.open_search.label',
    descriptionKey: 'settings.hotkeys.actions.open_search.description',
  },
  {
    id: 'show_quickpaste',
    group: 'quickpaste',
    labelKey: 'settings.hotkeys.actions.show_quickpaste.label',
    descriptionKey: 'settings.hotkeys.actions.show_quickpaste.description',
  },
  {
    id: 'paste_plain_text',
    group: 'quickpaste',
    labelKey: 'settings.hotkeys.actions.paste_plain_text.label',
    descriptionKey: 'settings.hotkeys.actions.paste_plain_text.description',
  },
  {
    id: 'paste_stack_next',
    group: 'quickpaste',
    labelKey: 'settings.hotkeys.actions.paste_stack_next.label',
    descriptionKey: 'settings.hotkeys.actions.paste_stack_next.description',
  },
  {
    id: 'paste_stack_previous',
    group: 'quickpaste',
    labelKey: 'settings.hotkeys.actions.paste_stack_previous.label',
    descriptionKey: 'settings.hotkeys.actions.paste_stack_previous.description',
  },
  {
    id: 'paste_stack_cancel',
    group: 'quickpaste',
    labelKey: 'settings.hotkeys.actions.paste_stack_cancel.label',
    descriptionKey: 'settings.hotkeys.actions.paste_stack_cancel.description',
  },
  {
    id: 'paste_stack_resume',
    group: 'quickpaste',
    labelKey: 'settings.hotkeys.actions.paste_stack_resume.label',
    descriptionKey: 'settings.hotkeys.actions.paste_stack_resume.description',
  },
  {
    id: 'paste_stack_restart',
    group: 'quickpaste',
    labelKey: 'settings.hotkeys.actions.paste_stack_restart.label',
    descriptionKey: 'settings.hotkeys.actions.paste_stack_restart.description',
  },
  {
    id: 'paste_stack_dismiss',
    group: 'quickpaste',
    labelKey: 'settings.hotkeys.actions.paste_stack_dismiss.label',
    descriptionKey: 'settings.hotkeys.actions.paste_stack_dismiss.description',
  },
  {
    id: 'open_notes',
    group: 'sections',
    labelKey: 'settings.hotkeys.actions.open_notes.label',
    descriptionKey: 'settings.hotkeys.actions.open_notes.description',
  },
  {
    id: 'open_compose',
    group: 'sections',
    labelKey: 'settings.hotkeys.actions.open_compose.label',
    descriptionKey: 'settings.hotkeys.actions.open_compose.description',
  },
  {
    id: 'open_tools',
    group: 'sections',
    labelKey: 'settings.hotkeys.actions.open_tools.label',
    descriptionKey: 'settings.hotkeys.actions.open_tools.description',
  },
  {
    id: 'open_settings',
    group: 'sections',
    labelKey: 'settings.hotkeys.actions.open_settings.label',
    descriptionKey: 'settings.hotkeys.actions.open_settings.description',
  },
  {
    id: 'open_settings_appearance',
    group: 'settings',
    labelKey: 'settings.hotkeys.actions.open_settings_appearance.label',
    descriptionKey: 'settings.hotkeys.actions.open_settings_appearance.description',
  },
  {
    id: 'open_settings_language',
    group: 'settings',
    labelKey: 'settings.hotkeys.actions.open_settings_language.label',
    descriptionKey: 'settings.hotkeys.actions.open_settings_language.description',
  },
  {
    id: 'open_settings_ai',
    group: 'settings',
    labelKey: 'settings.hotkeys.actions.open_settings_ai.label',
    descriptionKey: 'settings.hotkeys.actions.open_settings_ai.description',
  },
  {
    id: 'open_settings_security',
    group: 'settings',
    labelKey: 'settings.hotkeys.actions.open_settings_security.label',
    descriptionKey: 'settings.hotkeys.actions.open_settings_security.description',
  },
  {
    id: 'open_settings_hotkeys',
    group: 'settings',
    labelKey: 'settings.hotkeys.actions.open_settings_hotkeys.label',
    descriptionKey: 'settings.hotkeys.actions.open_settings_hotkeys.description',
  },
  {
    id: 'open_settings_storage',
    group: 'settings',
    labelKey: 'settings.hotkeys.actions.open_settings_storage.label',
    descriptionKey: 'settings.hotkeys.actions.open_settings_storage.description',
  },
  {
    id: 'open_settings_updates',
    group: 'settings',
    labelKey: 'settings.hotkeys.actions.open_settings_updates.label',
    descriptionKey: 'settings.hotkeys.actions.open_settings_updates.description',
  },
  {
    id: 'open_settings_sync',
    group: 'settings',
    labelKey: 'settings.hotkeys.actions.open_settings_sync.label',
    descriptionKey: 'settings.hotkeys.actions.open_settings_sync.description',
  },
  {
    id: 'open_settings_excluded_apps',
    group: 'settings',
    labelKey: 'settings.hotkeys.actions.open_settings_excluded_apps.label',
    descriptionKey: 'settings.hotkeys.actions.open_settings_excluded_apps.description',
  },
  {
    id: 'open_settings_collections',
    group: 'settings',
    labelKey: 'settings.hotkeys.actions.open_settings_collections.label',
    descriptionKey: 'settings.hotkeys.actions.open_settings_collections.description',
  },
  {
    id: 'open_settings_extension',
    group: 'settings',
    labelKey: 'settings.hotkeys.actions.open_settings_extension.label',
    descriptionKey: 'settings.hotkeys.actions.open_settings_extension.description',
  },
  {
    id: 'open_stats',
    group: 'sections',
    labelKey: 'settings.hotkeys.actions.open_stats.label',
    descriptionKey: 'settings.hotkeys.actions.open_stats.description',
  },
  {
    id: 'open_collections',
    group: 'sections',
    labelKey: 'settings.hotkeys.actions.open_collections.label',
    descriptionKey: 'settings.hotkeys.actions.open_collections.description',
  },
  {
    id: 'open_vault',
    group: 'sections',
    labelKey: 'settings.hotkeys.actions.open_vault.label',
    descriptionKey: 'settings.hotkeys.actions.open_vault.description',
  },
  {
    id: 'toggle_monitoring',
    group: 'system',
    labelKey: 'settings.hotkeys.actions.toggle_monitoring.label',
    descriptionKey: 'settings.hotkeys.actions.toggle_monitoring.description',
  },
];

export const VISIBLE_HOTKEY_ACTIONS = HOTKEY_ACTIONS.filter((action) => !STACK_HOTKEY_ACTION_SET.has(action.id));

export const DEFAULT_HOTKEY_CONFIG: HotkeyConfig = {
  bindings: {
    toggle_main_window: { enabled: true, modifiers: ['Ctrl', 'Shift'], key: 'KeyA' },
    open_home: { enabled: false, modifiers: [], key: null },
    open_search: { enabled: false, modifiers: [], key: null },
    show_quickpaste: { enabled: true, modifiers: ['Alt'], key: 'KeyV' },
    paste_plain_text: { enabled: true, modifiers: ['Alt', 'Shift'], key: 'KeyV' },
    paste_stack_next: { enabled: false, modifiers: [], key: null },
    paste_stack_previous: { enabled: false, modifiers: [], key: null },
    paste_stack_cancel: { enabled: false, modifiers: [], key: null },
    paste_stack_resume: { enabled: false, modifiers: [], key: null },
    paste_stack_restart: { enabled: false, modifiers: [], key: null },
    paste_stack_dismiss: { enabled: false, modifiers: [], key: null },
    open_notes: { enabled: false, modifiers: [], key: null },
    open_compose: { enabled: false, modifiers: [], key: null },
    open_tools: { enabled: false, modifiers: [], key: null },
    open_settings: { enabled: false, modifiers: [], key: null },
    open_settings_appearance: { enabled: false, modifiers: [], key: null },
    open_settings_language: { enabled: false, modifiers: [], key: null },
    open_settings_ai: { enabled: false, modifiers: [], key: null },
    open_settings_security: { enabled: false, modifiers: [], key: null },
    open_settings_hotkeys: { enabled: false, modifiers: [], key: null },
    open_settings_storage: { enabled: false, modifiers: [], key: null },
    open_settings_updates: { enabled: false, modifiers: [], key: null },
    open_settings_sync: { enabled: false, modifiers: [], key: null },
    open_settings_excluded_apps: { enabled: false, modifiers: [], key: null },
    open_settings_collections: { enabled: false, modifiers: [], key: null },
    open_settings_extension: { enabled: false, modifiers: [], key: null },
    open_stats: { enabled: false, modifiers: [], key: null },
    open_collections: { enabled: false, modifiers: [], key: null },
    open_vault: { enabled: false, modifiers: [], key: null },
    toggle_monitoring: { enabled: false, modifiers: [], key: null },
  },
};

function cloneBinding(binding: HotkeyBinding): HotkeyBinding {
  return {
    enabled: Boolean(binding.enabled),
    modifiers: [...binding.modifiers],
    key: binding.key ?? null,
  };
}

function cloneBindings(bindings: HotkeyConfig['bindings']): HotkeyConfig['bindings'] {
  return Object.fromEntries(
    HOTKEY_ACTIONS.map((action) => [action.id, cloneBinding(bindings[action.id])]),
  ) as HotkeyConfig['bindings'];
}

function disableRetiredStackBindings(bindings: HotkeyConfig['bindings']): HotkeyConfig['bindings'] {
  for (const actionId of STACK_HOTKEY_ACTIONS) {
    const binding = bindings[actionId];
    if (!binding) continue;
    bindings[actionId] = { ...binding, enabled: false };
  }
  return bindings;
}

export function ensureHotkeyConfig(config: HotkeyConfig | null | undefined): HotkeyConfig {
  const bindings = cloneBindings(DEFAULT_HOTKEY_CONFIG.bindings);
  if (config?.bindings) {
    for (const action of HOTKEY_ACTIONS) {
      const next = config.bindings[action.id];
      if (next) {
        bindings[action.id] = cloneBinding(next);
      }
    }
  }
  return { bindings: disableRetiredStackBindings(bindings) };
}

export function cloneHotkeyConfig(config: HotkeyConfig): HotkeyConfig {
  return ensureHotkeyConfig(config);
}

export function sortModifiers(modifiers: string[]): string[] {
  const unique = Array.from(new Set(modifiers.filter(Boolean))) as Array<'Ctrl' | 'Shift' | 'Alt' | 'Meta'>;
  return [...unique].sort(
    (left, right) => MODIFIER_ORDER.indexOf(left) - MODIFIER_ORDER.indexOf(right),
  );
}

export function normalizeHotkeyBinding(binding: HotkeyBinding): HotkeyBinding {
  return {
    enabled: Boolean(binding.enabled && binding.key),
    modifiers: sortModifiers(binding.modifiers),
    key: binding.key ?? null,
  };
}

export function hasHotkey(binding: HotkeyBinding): boolean {
  return Boolean(binding.enabled && binding.key);
}

export function bindingSignature(binding: HotkeyBinding): string | null {
  const normalized = normalizeHotkeyBinding(binding);
  if (!normalized.enabled || !normalized.key) {
    return null;
  }
  return [...normalized.modifiers, normalized.key].join('+');
}

function keyLabel(key: string | null): string {
  if (!key) return '';
  if (key.startsWith('Key')) return key.slice(3);
  if (key.startsWith('Digit')) return key.slice(5);
  if (key.startsWith('Numpad')) {
    const suffix = key.slice(6);
    return suffix.length === 1 ? `Num ${suffix}` : `Num ${suffix}`;
  }

  const labels: Record<string, string> = {
    Space: 'Space',
    Enter: 'Enter',
    Escape: 'Esc',
    Tab: 'Tab',
    Backspace: 'Backspace',
    Delete: 'Delete',
    Insert: 'Insert',
    Home: 'Home',
    End: 'End',
    PageUp: 'Page Up',
    PageDown: 'Page Down',
    ArrowUp: 'Up',
    ArrowDown: 'Down',
    ArrowLeft: 'Left',
    ArrowRight: 'Right',
    Minus: '-',
    Equal: '=',
    Comma: ',',
    Period: '.',
    Slash: '/',
    Semicolon: ';',
    Quote: '\'',
    BracketLeft: '[',
    BracketRight: ']',
    Backslash: '\\',
    Backquote: '`',
  };

  return labels[key] ?? key;
}

export function bindingDisplay(binding: HotkeyBinding, notSetLabel: string): string {
  const normalized = normalizeHotkeyBinding(binding);
  if (!normalized.enabled || !normalized.key) {
    return notSetLabel;
  }
  return [...normalized.modifiers.map((modifier) => modifier === 'Meta' ? 'Win' : modifier), keyLabel(normalized.key)].join('+');
}

export function hotkeyConflicts(config: HotkeyConfig): Record<string, HotkeyActionId[]> {
  const conflicts: Record<string, HotkeyActionId[]> = {};
  const seen = new Map<string, HotkeyActionId[]>();

  for (const action of VISIBLE_HOTKEY_ACTIONS) {
    const binding = config.bindings[action.id];
    if (!binding) continue;
    const signature = bindingSignature(binding);
    if (!signature) continue;
    const next = [...(seen.get(signature) ?? []), action.id];
    seen.set(signature, next);
  }

  for (const [signature, actionIds] of seen.entries()) {
    if (actionIds.length > 1) {
      conflicts[signature] = actionIds;
    }
  }

  return conflicts;
}

function isModifierCode(code: string): boolean {
  return code.startsWith('Control') || code.startsWith('Shift') || code.startsWith('Alt') || code.startsWith('Meta');
}

function normalizeEventCode(code: string): string | null {
  if (!code) return null;
  if (
    code.startsWith('Key')
    || code.startsWith('Digit')
    || code.startsWith('F')
    || code.startsWith('Numpad')
    || code.startsWith('Arrow')
    || code.startsWith('Bracket')
    || code.startsWith('Page')
  ) {
    return code;
  }

  const allowed = new Set([
    'Space',
    'Enter',
    'Escape',
    'Tab',
    'Backspace',
    'Delete',
    'Insert',
    'Home',
    'End',
    'Minus',
    'Equal',
    'Comma',
    'Period',
    'Slash',
    'Semicolon',
    'Quote',
    'Backslash',
    'Backquote',
  ]);

  return allowed.has(code) ? code : null;
}

export type CapturedHotkey = HotkeyBinding | 'clear' | 'cancel' | null;

export function captureHotkeyFromEvent(event: KeyboardEvent): CapturedHotkey {
  const code = event.code;
  if (event.key === 'Escape' && !event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey) {
    return 'cancel';
  }
  if (
    (event.key === 'Backspace' || event.key === 'Delete')
    && !event.ctrlKey
    && !event.shiftKey
    && !event.altKey
    && !event.metaKey
  ) {
    return 'clear';
  }
  if (isModifierCode(code)) {
    return null;
  }

  const normalizedCode = normalizeEventCode(code);
  if (!normalizedCode) {
    return null;
  }

  const modifiers: string[] = [];
  if (event.ctrlKey) modifiers.push('Ctrl');
  if (event.shiftKey) modifiers.push('Shift');
  if (event.altKey) modifiers.push('Alt');
  if (event.metaKey) modifiers.push('Meta');

  return {
    enabled: true,
    modifiers: sortModifiers(modifiers),
    key: normalizedCode,
  };
}
