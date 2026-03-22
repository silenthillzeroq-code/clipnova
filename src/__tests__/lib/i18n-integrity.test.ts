// i18n integrity tests — verify all locale files have the same keys
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const LOCALES_DIR = path.resolve(__dirname, '../../i18n/locales');
const SRC_DIR = path.resolve(__dirname, '../../');

/** Recursively extract all key paths from a nested object */
function extractKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      keys.push(...extractKeys(v as Record<string, unknown>, fullKey));
    } else {
      keys.push(fullKey);
    }
  }
  return keys.sort();
}

/** Load and parse a locale JSON file */
function loadLocale(filename: string): Record<string, unknown> {
  const filePath = path.join(LOCALES_DIR, filename);
  const raw = fs.readFileSync(filePath, 'utf-8');
  return JSON.parse(raw);
}

function walkSourceFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__' || entry.name === 'i18n') continue;
      walkSourceFiles(fullPath, acc);
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      acc.push(fullPath);
    }
  }
  return acc;
}

function extractTranslationUsages(files: string[]): string[] {
  const keys = new Set<string>();
  const literalTCall = /\bt\(\s*['"]([^'"]+)['"]/g;

  for (const file of files) {
    const raw = fs.readFileSync(file, 'utf-8');
    let match: RegExpExecArray | null;
    while ((match = literalTCall.exec(raw)) !== null) {
      keys.add(match[1]);
    }
  }

  return Array.from(keys).sort();
}

describe('i18n locale integrity', () => {
  const localeFiles = fs
    .readdirSync(LOCALES_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort();

  it('has at least 3 locale files', () => {
    expect(localeFiles.length).toBeGreaterThanOrEqual(3);
  });

  // Use English as the reference locale
  const enData = loadLocale('en.json');
  const enKeys = extractKeys(enData);
  const usedKeys = extractTranslationUsages(walkSourceFiles(SRC_DIR));

  it('English locale has keys', () => {
    expect(enKeys.length).toBeGreaterThan(50);
  });

  it('English locale covers all literal t(...) keys used in source', () => {
    const missing = usedKeys.filter((key) => !enKeys.includes(key));
    expect(missing, 'Missing keys used by source files').toEqual([]);
  });

  // Check each non-English locale
  for (const file of localeFiles) {
    if (file === 'en.json') continue;

    const lang = file.replace('.json', '');

    describe(`${lang} locale`, () => {
      const data = loadLocale(file);
      const keys = extractKeys(data);

      it(`has all keys that English has`, () => {
        const missing = enKeys.filter((k) => !keys.includes(k));
        if (missing.length > 0) {
          // Fail with helpful message
          expect(missing, `Missing keys in ${file}`).toEqual([]);
        }
      });

      it(`has no extra keys that English lacks`, () => {
        const extra = keys.filter((k) => !enKeys.includes(k));
        if (extra.length > 0) {
          expect(extra, `Extra keys in ${file}`).toEqual([]);
        }
      });

      it(`has no empty string values`, () => {
        const emptyKeys: string[] = [];
        function checkEmpty(obj: Record<string, unknown>, prefix = '') {
          for (const [k, v] of Object.entries(obj)) {
            const fullKey = prefix ? `${prefix}.${k}` : k;
            if (typeof v === 'string' && v.trim() === '') {
              emptyKeys.push(fullKey);
            } else if (v && typeof v === 'object' && !Array.isArray(v)) {
              checkEmpty(v as Record<string, unknown>, fullKey);
            }
          }
        }
        checkEmpty(data);
        expect(emptyKeys, `Empty values in ${file}`).toEqual([]);
      });

      it(`has no suspicious placeholder question-mark runs`, () => {
        const brokenKeys: string[] = [];
        function checkBroken(obj: Record<string, unknown>, prefix = '') {
          for (const [k, v] of Object.entries(obj)) {
            const fullKey = prefix ? `${prefix}.${k}` : k;
            if (typeof v === 'string' && /\?{3,}/.test(v)) {
              brokenKeys.push(fullKey);
            } else if (v && typeof v === 'object' && !Array.isArray(v)) {
              checkBroken(v as Record<string, unknown>, fullKey);
            }
          }
        }
        checkBroken(data);
        expect(brokenKeys, `Suspicious placeholder values in ${file}`).toEqual([]);
      });
    });
  }
});
