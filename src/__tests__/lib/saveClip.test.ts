import { afterEach, describe, expect, it, vi } from 'vitest';

import { buildSaveClipPlan, saveClipToFile } from '../../lib/saveClip';
import type { Clip } from '../../lib/types';

function makeClip(overrides: Partial<Clip> = {}): Clip {
  return {
    id: 'clip-123456',
    content: 'fn main() { println!(\"hi\"); }',
    content_type: 'code',
    content_hash: 'hash',
    created_at: '2025-01-01T12:00:00Z',
    updated_at: '2025-01-01T12:00:00Z',
    pinned: false,
    favorited: false,
    privacy_flag: false,
    deleted: false,
    source_app: null,
    source_url: null,
    source_title: null,
    ai_category: null,
    ai_summary: null,
    code_language: null,
    file_name: null,
    file_size: null,
    favicon: null,
    og_image: null,
    og_description: null,
    page_language: null,
    via_extension: false,
    tags: [],
    source_file_name: null,
    source_file_path: null,
    source_file_kind: null,
    source_file_meta: null,
    source_project_name: null,
    source_project_path: null,
    ...overrides,
  };
}

afterEach(() => {
  delete (globalThis as typeof globalThis & { showSaveFilePicker?: unknown }).showSaveFilePicker;
  vi.restoreAllMocks();
});

describe('buildSaveClipPlan', () => {
  it('suggests language-aware formats for code clips', () => {
    const plan = buildSaveClipPlan(makeClip(), 'fn main() {}', 'rust');

    expect(plan.defaultFormatId).toBe('rs');
    expect(plan.formats.map((format) => format.id)).toEqual(['rs', 'txt']);
    expect(plan.baseName).toContain('rust');
  });

  it('prioritizes markdown when text looks like markdown', () => {
    const plan = buildSaveClipPlan(
      makeClip({
        content_type: 'text',
        content: '# Title\n\n- item',
      }),
      '# Title\n\n- item',
      null,
    );

    expect(plan.defaultFormatId).toBe('md');
    expect(plan.formats.map((format) => format.id)).toEqual(['md', 'txt']);
  });
});

describe('saveClipToFile', () => {
  it('uses the save file picker when available', async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    const close = vi.fn().mockResolvedValue(undefined);
    const showSaveFilePicker = vi.fn().mockResolvedValue({
      name: 'snippet.rs',
      createWritable: vi.fn().mockResolvedValue({ write, close }),
    });
    (globalThis as typeof globalThis & { showSaveFilePicker?: unknown }).showSaveFilePicker = showSaveFilePicker;

    const result = await saveClipToFile({
      content: 'fn main() {}',
      baseName: 'snippet',
      format: { id: 'rs', extension: '.rs', mimeType: 'text/rust' },
      formats: [
        { id: 'rs', extension: '.rs', mimeType: 'text/rust' },
        { id: 'txt', extension: '.txt', mimeType: 'text/plain' },
      ],
    });

    expect(showSaveFilePicker).toHaveBeenCalled();
    expect(write).toHaveBeenCalled();
    expect(close).toHaveBeenCalled();
    expect(result).toEqual({
      cancelled: false,
      fileName: 'snippet.rs',
      method: 'picker',
    });
  });

  it('falls back to a browser download when no picker is available', async () => {
    const click = vi.fn();
    const originalCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tagName: string) => {
      const element = originalCreateElement(tagName);
      if (tagName === 'a') {
        Object.defineProperty(element, 'click', {
          value: click,
          configurable: true,
        });
      }
      return element;
    }) as typeof document.createElement);

    const result = await saveClipToFile({
      content: 'hello',
      baseName: 'note',
      format: { id: 'txt', extension: '.txt', mimeType: 'text/plain' },
      formats: [{ id: 'txt', extension: '.txt', mimeType: 'text/plain' }],
    });

    expect(click).toHaveBeenCalled();
    expect(result).toEqual({
      cancelled: false,
      fileName: 'note.txt',
      method: 'download',
    });
  });
});
