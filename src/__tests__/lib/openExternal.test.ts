import { beforeEach, describe, expect, it, vi } from 'vitest';

const { openUrlMock } = vi.hoisted(() => ({
  openUrlMock: vi.fn(),
}));

vi.mock('@tauri-apps/plugin-opener', () => ({
  openUrl: openUrlMock,
}));

import { normalizeExternalUrl, openExternalUrl } from '../../lib/openExternal';

describe('openExternal', () => {
  beforeEach(() => {
    openUrlMock.mockReset();
    vi.restoreAllMocks();
  });

  it('normalizes valid https urls', () => {
    expect(normalizeExternalUrl('https://clipnova.dev')).toBe('https://clipnova.dev/');
  });

  it('rejects unsupported protocols', () => {
    expect(normalizeExternalUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeExternalUrl('data:text/plain,hello')).toBeNull();
  });

  it('opens safe urls with plugin-opener first', async () => {
    openUrlMock.mockResolvedValueOnce(undefined);

    await expect(openExternalUrl('https://clipnova.dev')).resolves.toBe(true);
    expect(openUrlMock).toHaveBeenCalledWith('https://clipnova.dev/');
  });

  it('falls back to window.open when plugin-opener fails', async () => {
    openUrlMock.mockRejectedValueOnce(new Error('boom'));
    const openSpy = vi.spyOn(window, 'open').mockReturnValue({} as Window);
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    await expect(openExternalUrl('https://clipnova.dev')).resolves.toBe(true);
    expect(openSpy).toHaveBeenCalledWith('https://clipnova.dev/', '_blank', 'noopener,noreferrer');

    consoleSpy.mockRestore();
  });

  it('returns false for invalid urls', async () => {
    await expect(openExternalUrl('not a url')).resolves.toBe(false);
    expect(openUrlMock).not.toHaveBeenCalled();
  });
});
