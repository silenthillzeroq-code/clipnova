// spellcheck.ts — Offline spellcheck service using nspell + Hunspell dictionaries
// Dictionaries are loaded from /dictionaries/*.aff and *.dic (public folder)

export type SpellLang = 'en' | 'ru' | 'uk';

interface SpellInstance {
  correct: (word: string) => boolean;
  suggest: (word: string) => string[];
}

type NspellFactory = (aff: string, dic: string) => SpellInstance;

const spellers = new Map<SpellLang, SpellInstance>();
const loading = new Map<SpellLang, Promise<SpellInstance>>();
let nspellFactoryPromise: Promise<NspellFactory> | null = null;

async function loadNspellFactory(): Promise<NspellFactory> {
  if (!nspellFactoryPromise) {
    nspellFactoryPromise = (async () => {
      // @ts-expect-error — nspell ships without TypeScript declarations
      const module = await import('nspell');
      const factory = 'default' in module ? module.default : module;
      return factory as unknown as NspellFactory;
    })();
  }

  return nspellFactoryPromise;
}

/** Load a speller for the given language (cached) */
export async function getSpeller(lang: SpellLang): Promise<SpellInstance> {
  const cached = spellers.get(lang);
  if (cached) return cached;

  // Prevent duplicate loading
  const existing = loading.get(lang);
  if (existing) return existing;

  const promise = (async () => {
    try {
      const [affResp, dicResp, nspellFactory] = await Promise.all([
        fetch(`/dictionaries/${lang}.aff`),
        fetch(`/dictionaries/${lang}.dic`),
        loadNspellFactory(),
      ]);

      if (!affResp.ok || !dicResp.ok) {
        throw new Error(`Failed to load ${lang} dictionary`);
      }

      const [affText, dicText] = await Promise.all([
        affResp.text(),
        dicResp.text(),
      ]);

      const checker = nspellFactory(affText, dicText);
      spellers.set(lang, checker);
      return checker;
    } finally {
      loading.delete(lang);
    }
  })();

  loading.set(lang, promise);
  return promise;
}

/** Check if a word is spelled correctly */
export async function isCorrect(word: string, lang: SpellLang): Promise<boolean> {
  const speller = await getSpeller(lang);
  return speller.correct(word);
}

/** Get spelling suggestions for a word */
export async function suggest(word: string, lang: SpellLang): Promise<string[]> {
  const speller = await getSpeller(lang);
  return speller.suggest(word);
}

// Word extraction regex — letters + apostrophes, supports Cyrillic
const WORD_RE = /[a-zA-ZА-Яа-яЁёІіЇїЄєҐґ'']+/g;

export interface SpellError {
  word: string;
  index: number;
  suggestions: string[];
}

/** Find all misspelled words in text */
export async function checkText(text: string, lang: SpellLang): Promise<SpellError[]> {
  const speller = await getSpeller(lang);
  const errors: SpellError[] = [];

  let match: RegExpExecArray | null;
  WORD_RE.lastIndex = 0;

  while ((match = WORD_RE.exec(text)) !== null) {
    const word = match[0];
    // Skip short words (1-2 chars), numbers-only
    if (word.length < 2) continue;
    if (/^\d+$/.test(word)) continue;

    if (!speller.correct(word)) {
      errors.push({
        word,
        index: match.index,
        suggestions: speller.suggest(word).slice(0, 5),
      });
    }
  }

  return errors;
}

/** Auto-fix all misspelled words (use first suggestion) */
export async function fixAll(text: string, lang: SpellLang): Promise<string> {
  const errors = await checkText(text, lang);
  if (errors.length === 0) return text;

  // Apply fixes from end to start (so indices don't shift)
  let result = text;
  for (let i = errors.length - 1; i >= 0; i--) {
    const err = errors[i];
    if (err.suggestions.length > 0) {
      result =
        result.substring(0, err.index) +
        err.suggestions[0] +
        result.substring(err.index + err.word.length);
    }
  }

  return result;
}

/** Detect the primary language of text (simple heuristic) */
export function detectLang(text: string): SpellLang {
  // Count Cyrillic vs Latin characters
  const cyrillic = (text.match(/[А-Яа-яЁё]/g) || []).length;
  const ukrainian = (text.match(/[ІіЇїЄєҐґ]/g) || []).length;
  const latin = (text.match(/[a-zA-Z]/g) || []).length;

  if (cyrillic > latin) {
    // If significant Ukrainian-specific chars, mark as Ukrainian
    return ukrainian > cyrillic * 0.05 ? 'uk' : 'ru';
  }
  return 'en';
}
