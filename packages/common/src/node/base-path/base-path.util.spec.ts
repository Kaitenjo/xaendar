import { describe, expect, it } from 'vitest';
import { getBasePath } from './base-path.util';

describe('getBasePath()', () => {
  it('gives the folder of the first <base href> of the template, encoded as the path of a request', () => {
    expect(getBasePath('<html><head><base href="/shop/"><base href="/other/"></head></html>')).toBe('/shop/');
    expect(getBasePath('<base target="_blank"><base href="https://example.com/shop/index.html">')).toBe('/shop/');
    expect(getBasePath('<base href="/caffè&amp;tè/">')).toBe('/caff%C3%A8&t%C3%A8/');
  });

  it('gives the root of the origin without a <base href>, or with one naming no folder', () => {
    expect(getBasePath('<head><!-- <base href="/shop/"> --><script>const base = \'<base href="/shop/">\';</script></head>')).toBe('/');
    expect(getBasePath('<base href="./">')).toBe('/');
    expect(getBasePath('<base href="/shop">')).toBe('/');
    expect(getBasePath('<base href="http://[">')).toBe('/');
    expect(getBasePath('<base href="data:text/plain,shop">')).toBe('/');
  });
});
