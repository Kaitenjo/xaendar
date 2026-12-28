import { describe, expect, it } from 'vitest';
import { encodePath, patternToRegExp } from './path-pattern.utils';

describe('patternToRegExp', () => {
  it.each([
    ['logout', ['logout'], ['logout/now', 'my-logout']],
    ['/logout/', ['logout'], ['log']],
    ['reports/:id/export', ['reports/3/export'], ['reports/export', 'reports/3/4/export']],
    ['auth/**', ['auth', 'auth/callback', 'auth/a/b'], ['author']],
    ['**', ['', 'a', 'a/b'], []],
    ['**/*.png', ['a.png', 'x/y/a.png'], ['a.png/b', 'a_png']],
    ['images/**/big', ['images/big', 'images/a/b/big'], ['images/a']],
    ['città/*', ['citt%C3%A0/roma'], ['citt%C3%A0/roma/centro', 'citt%C3%A0']]
  ])('%s', (pattern, matching, others) => {
    const expression = new RegExp(patternToRegExp(pattern));
    expect(matching.filter(path => !expression.test(path))).toEqual([]);
    expect(others.filter(path => expression.test(path))).toEqual([]);
  });
});

describe('encodePath', () => {
  it('encodes what a URL would read otherwise', () => {
    expect(encodePath('a b/#1?.svg')).toBe('a%20b/%231%3F.svg');
  });
});
