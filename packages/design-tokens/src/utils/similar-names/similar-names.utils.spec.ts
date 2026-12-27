import { describe, expect, it } from 'vitest';
import { countChanges, createClosestSearch, createMisspellingSearch } from './similar-names.utils';

describe('countChanges()', () => {
  it('counts the characters added, removed, replaced and swapped', () => {
    expect([['', 'abc'], ['abc', ''], ['abc', 'abc'], ['abc', 'axc'], ['abc', 'abcd'], ['abc', 'acb']].map(([from, to]) => countChanges(from, to))).toEqual([3, 3, 0, 1, 1, 1]);
  });
});

describe('createMisspellingSearch()', () => {
  it.each([['--app-acent', '--app-accent'], ['--app-accnet', '--app-accent'], ['--appAccent', '--app-accent'], ['--app-surfaec-1', '--app-surface-1']])('takes %s for %s', (name, other) => {
    expect(createMisspellingSearch(['--app-text', other, `${other}s`])(name)).toBe(other);
  });

  it.each([['--space-1', '--space-2'], ['--size-h100', '--size-h200'], ['--app-bg', '--app-fg'], ['--app-accent', '--app-accent-soft'], ['--app-accent', '--app-acc'], ['--app-text', '--ui-texts']])('keeps %s and %s apart', (name, other) => {
    expect(createMisspellingSearch([other])(name)).toBeUndefined();
  });

  it('finds nothing more once it has compared too much', () => {
    // Each name takes 10 and its 3 words, and the word written wrong 100 and 7 × 7
    const search = createMisspellingSearch(['--surface'], 13 + 149 + 13 + 148);

    expect([search('--surfcae'), search('--surfaec'), search('--Surface'), search('--surfcae')]).toEqual(['--surface', undefined, undefined, '--surface']);
  });
});

describe('createClosestSearch()', () => {
  it('finds the closest name, when one is close', () => {
    expect(createClosestSearch(['--app-accents', '--app-accent', '--app-text'])('--app-acent')).toBe('--app-accent');
    expect(createClosestSearch(['--ui-gap'])('--app-acent')).toBeUndefined();
    expect(createClosestSearch(['--something-else-entirely'])('--app-acent')).toBeUndefined();
  });

  it('finds nothing more once it has compared too much', () => {
    // Each name takes 10, and one of about its length 100 and 6 × 6 too
    const search = createClosestSearch(['--abcd', '--abc'], 10 + 136 + 10 + 10 + 135);

    expect([search('--abce'), search('--abcf'), search('--abce')]).toEqual(['--abcd', undefined, '--abcd']);
  });
});
