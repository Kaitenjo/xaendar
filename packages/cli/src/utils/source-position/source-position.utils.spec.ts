import { describe, expect, it } from 'vitest';
import { getLine } from './source-position.utils';

describe('getLine()', () => {
  it('gives the line of an offset, from 1', () => {
    const text = 'a\nbc\n\nd';

    expect([0, 1, 2, 4, 5, 6, 7].map(offset => getLine(text, offset))).toEqual([1, 1, 2, 2, 3, 4, 4]);
  });

  it('gives the first line of a text with no line break', () => {
    expect(getLine('abc', 2)).toBe(1);
  });
});
