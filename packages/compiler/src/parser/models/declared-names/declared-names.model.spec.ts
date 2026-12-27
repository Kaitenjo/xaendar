import { describe, expect, it } from 'vitest';
import { DeclaredNames } from './declared-names.model';

describe('DeclaredNames', () => {
  it('declares a name once, and takes back the ones declared after a point', () => {
    const names = new DeclaredNames();
    names.add('id');
    const { size } = names;
    names.add('title');
    names.add('id');
    names.add('lang');
    names.add('title');

    expect(names.size).toBe(3);
    expect(names.takeBack(size)).toEqual(['title', 'lang']);
    expect([names.has('id'), names.has('title'), names.has('lang'), names.size]).toEqual([true, false, false, 1]);
  });
});
