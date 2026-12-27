import { describe, expect, it } from 'vitest';
import { copyValues } from './copy-values.utils';

describe('copyValues()', () => {
  it('copies the texts in arrays, maps and objects, at any depth, and leaves the rest as it is', () => {
    const value = { short: '--a', long: ['--a-name-longer-than-à', '--a-name-longer-than-à'], map: new Map([['--a-name-longer-than-b', { syntax: '<color>', inherits: false }]]), span: { start: 0, end: 3 } };
    const copy = copyValues(value);

    expect(copy).toEqual(value);
    expect([copy.long === value.long, copy.map === value.map, copy.span === value.span]).toEqual([false, false, false]);
  });

  it('copies once an array found many times', () => {
    const rules = [':root'];
    const [first, second] = copyValues([{ rules }, { rules }]);

    expect(first.rules).toEqual(rules);
    expect(first.rules).not.toBe(rules);
    expect(second.rules).toBe(first.rules);
  });
});
