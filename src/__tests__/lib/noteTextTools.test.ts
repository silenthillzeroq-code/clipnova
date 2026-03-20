import { describe, expect, it } from 'vitest';
import { autoFormatNoteText, cleanNoteText } from '../../lib/noteTextTools';

describe('noteTextTools', () => {
  it('auto formats punctuation spacing and sentence starts', () => {
    const input = 'hello,world. second sentence!third line';
    expect(autoFormatNoteText(input)).toBe('Hello, world. Second sentence! Third line');
  });

  it('cleans zero-width chars, non-breaking spaces, and excessive blank lines', () => {
    const input = '\u200BHello\u00a0\u00a0world  \n\n\n second line\t\t';
    expect(cleanNoteText(input)).toBe('Hello world\n\nsecond line');
  });
});
