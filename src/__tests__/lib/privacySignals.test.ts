import { describe, expect, it } from 'vitest';
import {
  getComposeReferencedClipIds,
  isComposeBlockPrivacySensitive,
} from '../../lib/privacySignals';

describe('privacySignals', () => {
  it('collects referenced compose clip ids from source and pinned ids', () => {
    expect(getComposeReferencedClipIds('clip-1', '["clip-2","clip-1","clip-3"]')).toEqual([
      'clip-1',
      'clip-2',
      'clip-3',
    ]);
  });

  it('treats blocks without provenance as non-sensitive', () => {
    expect(isComposeBlockPrivacySensitive(null, null, [])).toBe(false);
  });

  it('treats blocks with referenced private clip as sensitive', () => {
    expect(isComposeBlockPrivacySensitive('clip-1', null, [
      { id: 'clip-1', privacy_flag: true },
    ])).toBe(true);
  });

  it('treats blocks with missing referenced clips as sensitive by default', () => {
    expect(isComposeBlockPrivacySensitive('clip-1', '["clip-2"]', [
      { id: 'clip-1', privacy_flag: false },
    ])).toBe(true);
  });
});
