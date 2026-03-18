// Unit tests for src/lib/spellcheck.ts — detectLang (pure function, no network)
import { describe, it, expect } from 'vitest';
import { detectLang } from '../../lib/spellcheck';

describe('detectLang', () => {
  it('English text → "en"', () => {
    expect(detectLang('Hello world, this is a test')).toBe('en');
  });

  it('Russian text → "ru"', () => {
    expect(detectLang('Привет мир, это тест')).toBe('ru');
  });

  it('Ukrainian text (with ії, є, ґ) → "uk"', () => {
    expect(detectLang('Привіт світе, це їжак і ґава')).toBe('uk');
  });

  it('mixed text with mostly Latin → "en"', () => {
    expect(detectLang('Hello мир world')).toBe('en');
  });

  it('mixed text with mostly Cyrillic → "ru"', () => {
    expect(detectLang('Привет world мир тест')).toBe('ru');
  });

  it('empty string → "en" (default)', () => {
    expect(detectLang('')).toBe('en');
  });

  it('numbers only → "en"', () => {
    expect(detectLang('12345 67890')).toBe('en');
  });

  it('emoji only → "en"', () => {
    expect(detectLang('🎨🦔💻')).toBe('en');
  });

  it('Ukrainian threshold: >5% Ukrainian chars of cyrillic total', () => {
    // "і" is Ukrainian-specific, 1 out of 10 cyrillic = 10% → uk
    expect(detectLang('абвгдежзіклмн')).toBe('uk');
  });

  it('Russian with 0 Ukrainian chars → "ru"', () => {
    expect(detectLang('абвгдежзиклмн')).toBe('ru');
  });
});
