import { describe, expect, it } from 'vitest';
import { allValues, firstValues, resolveQuery } from './query.utils';

const current = new URLSearchParams('a=1&b=2&b=3');

describe('resolveQuery', () => {
  it('replaces the current query by default', () => {
    expect(resolveQuery(current, new URLSearchParams('c=4'), { d: 5 }).toString()).toBe('c=4&d=5');
    expect(resolveQuery(current, new URLSearchParams('c=4'), undefined, 'replace').toString()).toBe('c=4');
  });

  it('merges into the current query, the target and the option replacing their parameters, null and undefined removing one', () => {
    expect(resolveQuery(current, new URLSearchParams('b=9&b=8'), { a: null, e: undefined, f: [false, 1] }, 'merge').toString()).toBe('b=9&b=8&f=false&f=1');
  });

  it('preserves the current query, ignoring the others', () => {
    expect(resolveQuery(current, new URLSearchParams('c=4'), { d: 5 }, 'preserve').toString()).toBe('a=1&b=2&b=3');
  });
});

describe('firstValues and allValues', () => {
  it('read the first and every value of each parameter', () => {
    expect(firstValues('?a=1&b=2&b=3')).toEqual({ a: '1', b: '2' });
    expect(allValues('a=1&b=2&b=3')).toEqual({ a: ['1'], b: ['2', '3'] });
  });
});
