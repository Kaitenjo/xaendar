import { describe, expect, it } from 'vitest';
import { parseByteRange } from './byte-range.util';

describe('parseByteRange()', () => {
  it.each([
    ['bytes=0-1', { start: 0, end: 1 }],
    ['bytes=4-', { start: 4, end: 9 }],
    ['bytes=4-400', { start: 4, end: 9 }],
    ['bytes=-3', { start: 7, end: 9 }],
    ['bytes=-400', { start: 0, end: 9 }]
  ])('reads the part %s asks for', (header, range) => {
    expect(parseByteRange(header, 10)).toEqual(range);
  });

  it.each(['bytes=10-', 'bytes=10-20', 'bytes=-0'])('gives null for %s, which the file does not reach', header => {
    expect(parseByteRange(header, 10)).toBeNull();
  });

  it.each([undefined, '', 'bytes=-', 'bytes=5-2', 'bytes=0-1,4-5', 'items=0-1', 'bytes=a-b'])('leaves the whole file for %s', header => {
    expect(parseByteRange(header, 10)).toBeUndefined();
  });
});
