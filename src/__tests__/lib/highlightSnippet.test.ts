import { describe, expect, it } from 'vitest';

import { buildClipHighlightedSnippet } from '../../lib/highlightSnippet';

describe('buildClipHighlightedSnippet', () => {
  it('prefers content matches over OCR matches', () => {
    const result = buildClipHighlightedSnippet(
      {
        content: 'Primary visible text',
        ocr_text: 'OCR fallback text',
      },
      'visible',
    );

    expect(result.fromOcr).toBe(false);
    expect(result.parts?.some((part) => part.highlighted && part.text === 'visible')).toBe(true);
  });

  it('falls back to OCR text when content does not match', () => {
    const result = buildClipHighlightedSnippet(
      {
        content: 'Image clip',
        ocr_text: 'Invoice total 42',
      },
      'Invoice',
    );

    expect(result.fromOcr).toBe(true);
    expect(result.parts?.some((part) => part.highlighted && part.text === 'Invoice')).toBe(true);
  });
});
