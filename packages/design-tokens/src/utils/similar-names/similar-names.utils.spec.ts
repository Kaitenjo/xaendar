import { describe, expect, it } from 'vitest';
import { countChanges, findClosestName, isMisspelling } from './similar-names.utils';

describe('countChanges()', () => {
  it('counts the characters added, removed, replaced and swapped', () => {
    expect([['', 'abc'], ['abc', ''], ['abc', 'abc'], ['abc', 'axc'], ['abc', 'abcd'], ['abc', 'acb']].map(([from, to]) => countChanges(from, to))).toEqual([3, 3, 0, 1, 1, 1]);
  });
});

describe('isMisspelling()', () => {
  it.each([['--app-acent', '--app-accent'], ['--app-accnet', '--app-accent'], ['--appAccent', '--app-accent'], ['--app-surfaec-1', '--app-surface-1']])('takes %s for %s', (name, other) => {
    expect(isMisspelling(name, other)).toBe(true);
  });

  it.each([['--app-accent', '--app-accent'], ['--space-1', '--space-2'], ['--size-h100', '--size-h200'], ['--app-bg', '--app-fg'], ['--app-accent', '--app-accent-soft'], ['--app-text', '--ui-texts']])('keeps %s and %s apart', (name, other) => {
    expect(isMisspelling(name, other)).toBe(false);
  });
});

describe('findClosestName()', () => {
  it('finds the closest name, when one is close', () => {
    expect(findClosestName('--app-acent', ['--app-accents', '--app-accent', '--app-text'])).toBe('--app-accent');
    expect(findClosestName('--app-acent', ['--ui-gap'])).toBeUndefined();
    expect(findClosestName('--app-acent', ['--something-else-entirely'])).toBeUndefined();
  });
});
