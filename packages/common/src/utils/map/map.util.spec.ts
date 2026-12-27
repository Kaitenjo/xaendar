import { describe, expect, it, vi } from 'vitest';
import { getOrInsertComputed } from './map.util';

describe('getOrInsertComputed', () => {
  it('inserts and returns the value computed from the key when the map does not have it', () => {
    const lengths = new Map<string, number>();

    expect(getOrInsertComputed(lengths, 'abc', key => key.length)).toBe(3);
    expect(lengths).toEqual(new Map([['abc', 3]]));
  });

  it('returns the value of the map without computing one', () => {
    const names = ['a'];
    const compute = vi.fn(() => ['b']);

    expect(getOrInsertComputed(new Map([['key', names]]), 'key', compute)).toBe(names);
    expect(compute).not.toHaveBeenCalled();
  });

  it('keeps an undefined the map holds', () => {
    const compute = vi.fn(() => 1);

    expect(getOrInsertComputed(new Map<string, number | undefined>([['key', undefined]]), 'key', compute)).toBeUndefined();
    expect(compute).not.toHaveBeenCalled();
  });
});
