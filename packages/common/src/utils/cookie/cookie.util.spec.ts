import { afterEach, describe, expect, it, vi } from 'vitest';
import { readCookie } from './cookie.util';

describe('readCookie()', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ['theme=sepia', 'sepia'],
    ['a=1; theme=sepia; b=2', 'sepia'],
    ['a=1;theme = sepia ;b=2', 'sepia'],
    ['xtheme=1; Theme=2; theme=3', '3'],
    ['theme=1; theme=2', '1'],
    ['theme=a=b', 'a=b'],
    ['theme="a"', '"a"'],
    ['theme=', ''],
    ['theme=a%20b%3Bc', 'a b;c'],
    ['theme=100%', '100%'],
    ['theme', undefined],
    ['a=theme=1', undefined],
    ['', undefined],
    [null, undefined]
  ])('reads %o as %o', (cookies, value) => {
    expect(readCookie('theme', cookies)).toBe(value);
  });

  it('reads the name as a text, never as a pattern nor as a member of an object', () => {
    expect(readCookie('a.c', 'abc=1; a.c=2')).toBe('2');
    expect(readCookie('toString', 'a=1')).toBeUndefined();
  });

  it('reads the header of a request, never the cookies of the document with one', () => {
    vi.stubGlobal('document', { cookie: 'theme=dark' });
    expect(readCookie('theme', new Request('http://localhost', { headers: { cookie: 'theme=sepia' } }))).toBe('sepia');
    expect(readCookie('theme', new Request('http://localhost'))).toBeUndefined();
  });

  it('reads the cookies of the document without a request, none on a server', () => {
    const request: Request | undefined = undefined;
    expect(readCookie('theme', request)).toBeUndefined();
    vi.stubGlobal('document', { cookie: 'theme=dark' });
    expect(readCookie('theme', request)).toBe('dark');
    expect(readCookie('theme')).toBe('dark');
  });
});
