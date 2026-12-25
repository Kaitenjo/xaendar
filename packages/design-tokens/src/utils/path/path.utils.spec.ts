import { describe, expect, it } from 'vitest';
import { isInFolder } from './path.utils';

describe('isInFolder()', () => {
  it('compares whole names of folders', () => {
    expect([isInFolder('/a/b/c.css', '/a/b'), isInFolder('/a/b.css', '/'), isInFolder('/a/bc.css', '/a/b')]).toEqual([true, true, false]);
  });
});
