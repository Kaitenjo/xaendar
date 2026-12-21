import { describe, expect, it } from 'vitest';
import { digest } from './digest.utils';

describe('digest', () => {
  it('gives the same digest for the same text', () => {
    expect(digest('Hello, {name}!')).toBe(digest('Hello, {name}!'));
  });

  it('gives fixed digests, which the ids of the catalogs rely on', () => {
    expect(digest('')).toBe('wvjl67o803');
    expect(digest('Hello')).toMatch(/^[0-9a-z]{1,11}$/);
  });

  it('tells apart texts differing by a character', () => {
    const digests = new Set(['a', 'b', 'ab', 'ba', 'A', 'a ', ' a', 'à'].map(digest));
    expect(digests.size).toBe(8);
  });
});
