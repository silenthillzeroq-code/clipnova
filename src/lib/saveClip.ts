import type { Clip } from './types';

export interface SaveClipFormatOption {
  id: string;
  extension: string;
  mimeType: string;
}

export interface SaveClipPlan {
  baseName: string;
  defaultFormatId: string;
  detectedLanguage: string | null;
  formats: SaveClipFormatOption[];
}

export interface SaveClipResult {
  cancelled: boolean;
  fileName: string | null;
  method: 'picker' | 'download' | null;
}

interface SaveFilePickerWritable {
  write: (data: Blob | string) => Promise<void>;
  close: () => Promise<void>;
}

interface SaveFilePickerHandle {
  name: string;
  createWritable: () => Promise<SaveFilePickerWritable>;
}

interface SaveFilePickerType {
  description: string;
  accept: Record<string, string[]>;
}

interface SaveFilePickerOptions {
  suggestedName: string;
  excludeAcceptAllOption?: boolean;
  types?: SaveFilePickerType[];
}

type SaveFilePickerFn = (options: SaveFilePickerOptions) => Promise<SaveFilePickerHandle>;

const GENERIC_TEXT_FORMAT: SaveClipFormatOption = {
  id: 'txt',
  extension: '.txt',
  mimeType: 'text/plain',
};

const CODE_FORMATS: Record<string, SaveClipFormatOption[]> = {
  javascript: [
    { id: 'js', extension: '.js', mimeType: 'text/javascript' },
    { id: 'mjs', extension: '.mjs', mimeType: 'text/javascript' },
    GENERIC_TEXT_FORMAT,
  ],
  typescript: [
    { id: 'ts', extension: '.ts', mimeType: 'text/typescript' },
    { id: 'tsx', extension: '.tsx', mimeType: 'text/tsx' },
    GENERIC_TEXT_FORMAT,
  ],
  jsx: [
    { id: 'jsx', extension: '.jsx', mimeType: 'text/jsx' },
    { id: 'js', extension: '.js', mimeType: 'text/javascript' },
    GENERIC_TEXT_FORMAT,
  ],
  tsx: [
    { id: 'tsx', extension: '.tsx', mimeType: 'text/tsx' },
    { id: 'ts', extension: '.ts', mimeType: 'text/typescript' },
    GENERIC_TEXT_FORMAT,
  ],
  python: [
    { id: 'py', extension: '.py', mimeType: 'text/x-python' },
    GENERIC_TEXT_FORMAT,
  ],
  html: [
    { id: 'html', extension: '.html', mimeType: 'text/html' },
    GENERIC_TEXT_FORMAT,
  ],
  css: [
    { id: 'css', extension: '.css', mimeType: 'text/css' },
    GENERIC_TEXT_FORMAT,
  ],
  json: [
    { id: 'json', extension: '.json', mimeType: 'application/json' },
    GENERIC_TEXT_FORMAT,
  ],
  markdown: [
    { id: 'md', extension: '.md', mimeType: 'text/markdown' },
    GENERIC_TEXT_FORMAT,
  ],
  cpp: [
    { id: 'cpp', extension: '.cpp', mimeType: 'text/x-c++src' },
    { id: 'h', extension: '.h', mimeType: 'text/x-chdr' },
    GENERIC_TEXT_FORMAT,
  ],
  'c++': [
    { id: 'cpp', extension: '.cpp', mimeType: 'text/x-c++src' },
    { id: 'h', extension: '.h', mimeType: 'text/x-chdr' },
    GENERIC_TEXT_FORMAT,
  ],
  c: [
    { id: 'c', extension: '.c', mimeType: 'text/x-csrc' },
    { id: 'h', extension: '.h', mimeType: 'text/x-chdr' },
    GENERIC_TEXT_FORMAT,
  ],
  java: [
    { id: 'java', extension: '.java', mimeType: 'text/x-java-source' },
    GENERIC_TEXT_FORMAT,
  ],
  rust: [
    { id: 'rs', extension: '.rs', mimeType: 'text/rust' },
    GENERIC_TEXT_FORMAT,
  ],
  sql: [
    { id: 'sql', extension: '.sql', mimeType: 'application/sql' },
    GENERIC_TEXT_FORMAT,
  ],
  xml: [
    { id: 'xml', extension: '.xml', mimeType: 'application/xml' },
    GENERIC_TEXT_FORMAT,
  ],
  php: [
    { id: 'php', extension: '.php', mimeType: 'application/x-httpd-php' },
    GENERIC_TEXT_FORMAT,
  ],
};

const TEXT_FORMATS: SaveClipFormatOption[] = [
  GENERIC_TEXT_FORMAT,
  { id: 'md', extension: '.md', mimeType: 'text/markdown' },
];

function uniqFormats(formats: SaveClipFormatOption[]): SaveClipFormatOption[] {
  const seen = new Set<string>();
  return formats.filter((format) => {
    if (seen.has(format.id)) return false;
    seen.add(format.id);
    return true;
  });
}

function stripExtension(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '');
}

export function sanitizeFileStem(value: string): string {
  const normalized = value
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return normalized.length > 0 ? normalized : 'clipnova-clip';
}

export function ensureExtension(fileName: string, extension: string): string {
  const trimmed = fileName.trim();
  if (trimmed.toLowerCase().endsWith(extension.toLowerCase())) {
    return trimmed;
  }
  return `${trimmed}${extension}`;
}

export function formatCodeLanguageLabel(language: string | null): string {
  switch ((language ?? '').toLowerCase()) {
    case 'javascript':
      return 'JavaScript';
    case 'typescript':
      return 'TypeScript';
    case 'jsx':
      return 'JSX';
    case 'tsx':
      return 'TSX';
    case 'python':
      return 'Python';
    case 'html':
      return 'HTML';
    case 'css':
      return 'CSS';
    case 'json':
      return 'JSON';
    case 'markdown':
      return 'Markdown';
    case 'cpp':
      return 'C++';
    case 'c++':
      return 'C++';
    case 'c':
      return 'C';
    case 'java':
      return 'Java';
    case 'rust':
      return 'Rust';
    case 'sql':
      return 'SQL';
    case 'xml':
      return 'XML';
    case 'php':
      return 'PHP';
    case 'mermaid':
      return 'Mermaid';
    case 'math':
      return 'Math';
    case 'plaintext':
      return 'Plain Text';
    default:
      return 'Plain Text';
  }
}

function looksLikeMarkdown(content: string): boolean {
  return /(^|\n)(#{1,6}\s+|[-*+]\s+|\d+\.\s+|> |\|.+\||```)/m.test(content);
}

function buildBaseName(clip: Clip, detectedLanguage: string | null): string {
  if (clip.file_name) {
    return sanitizeFileStem(stripExtension(clip.file_name));
  }

  if (clip.source_title) {
    return sanitizeFileStem(clip.source_title.slice(0, 60));
  }

  const shortId = clip.id.length > 6
    ? `${clip.id.slice(0, 2).toLowerCase()}-${clip.id.slice(-4).toLowerCase()}`
    : clip.id.toLowerCase();

  if (clip.content_type === 'code' && detectedLanguage) {
    return sanitizeFileStem(`clipnova-${detectedLanguage}-${shortId}`);
  }

  return sanitizeFileStem(`clipnova-${clip.content_type}-${shortId}`);
}

export function buildSaveClipPlan(
  clip: Clip,
  content: string,
  detectedLanguage: string | null,
): SaveClipPlan {
  if (clip.content_type === 'code') {
    const languageKey = (detectedLanguage ?? '').toLowerCase();
    const formats = uniqFormats(CODE_FORMATS[languageKey] ?? [GENERIC_TEXT_FORMAT]);
    return {
      baseName: buildBaseName(clip, detectedLanguage),
      defaultFormatId: formats[0].id,
      detectedLanguage,
      formats,
    };
  }

  const formats = looksLikeMarkdown(content)
    ? [TEXT_FORMATS[1], TEXT_FORMATS[0]]
    : [TEXT_FORMATS[0], TEXT_FORMATS[1]];

  return {
    baseName: buildBaseName(clip, null),
    defaultFormatId: formats[0].id,
    detectedLanguage: null,
    formats,
  };
}

function getPickerTypes(formats: SaveClipFormatOption[]): SaveFilePickerType[] {
  return formats.map((format) => ({
    description: format.extension.toUpperCase().replace('.', ''),
    accept: {
      [format.mimeType]: [format.extension],
    },
  }));
}

function getSaveFilePicker(): SaveFilePickerFn | null {
  const candidate = (globalThis as typeof globalThis & { showSaveFilePicker?: SaveFilePickerFn }).showSaveFilePicker;
  return typeof candidate === 'function' ? candidate : null;
}

function triggerBrowserDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export async function saveClipToFile(options: {
  content: string;
  baseName: string;
  format: SaveClipFormatOption;
  formats: SaveClipFormatOption[];
}): Promise<SaveClipResult> {
  const fileName = ensureExtension(sanitizeFileStem(options.baseName), options.format.extension);
  const blob = new Blob([options.content], {
    type: `${options.format.mimeType};charset=utf-8`,
  });

  const saveFilePicker = getSaveFilePicker();

  if (saveFilePicker) {
    try {
      const handle = await saveFilePicker({
        suggestedName: fileName,
        excludeAcceptAllOption: false,
        types: getPickerTypes(options.formats),
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return {
        cancelled: false,
        fileName: handle.name || fileName,
        method: 'picker',
      };
    } catch (error) {
      const name = error instanceof Error ? error.name : '';
      if (name === 'AbortError') {
        return {
          cancelled: true,
          fileName: null,
          method: null,
        };
      }
    }
  }

  triggerBrowserDownload(blob, fileName);
  return {
    cancelled: false,
    fileName,
    method: 'download',
  };
}
