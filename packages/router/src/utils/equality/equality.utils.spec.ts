import { describe, expect, it } from 'vitest';
import { sameList, sameListRecord, sameRecord } from './equality.utils';

describe('equality', () => {
  it('compares records', () => {
    expect(sameRecord({ a: 1, b: NaN }, { b: NaN, a: 1 })).toBe(true);
    expect(sameRecord({ a: 1 }, { a: 1, b: 2 })).toBe(false);
    expect(sameRecord({ a: 1 }, { b: 1 })).toBe(false);
    expect(sameRecord({ a: 1 }, { a: 2 })).toBe(false);
  });

  it('compares lists', () => {
    expect(sameList([1, 'a'], [1, 'a'])).toBe(true);
    expect(sameList([1], [1, 2])).toBe(false);
    expect(sameList([{}], [{}])).toBe(false);
  });

  it('compares records of lists', () => {
    expect(sameListRecord({ a: ['1', '2'] }, { a: ['1', '2'] })).toBe(true);
    expect(sameListRecord({ a: ['1'] }, { a: ['1'], b: [] })).toBe(false);
    expect(sameListRecord({ a: ['1'] }, { b: ['1'] })).toBe(false);
    expect(sameListRecord({ a: ['1'] }, { a: ['2'] })).toBe(false);
  });
});
