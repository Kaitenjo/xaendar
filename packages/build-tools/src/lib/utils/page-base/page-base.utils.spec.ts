import { describe, expect, it } from 'vitest';
import { describeBaseMismatch } from './page-base.utils';

describe('describeBaseMismatch()', () => {
  it('names the <base href> to write when Vite alone has the folder, or another one', () => {
    expect(describeBaseMismatch('<head></head>', '/shop/')).toBe('The server answers the pages below /, the <base href> of index.html, while they load their files below /shop/, the base of Vite, where it finds none, unless a proxy removes that path: write <base href="/shop/" /> first in the <head> of index.html, and give renderPage() and renderToStream() the same base');
    expect(describeBaseMismatch('<head><base href="/store/"></head>', '/shop/')).toContain('below /store/, the <base href> of index.html, while they load their files below /shop/, the base of Vite, where it finds none, unless a proxy removes that path: write <base href="/shop/" />');
  });

  it('names the base of Vite to set when the page alone has the folder', () => {
    expect(describeBaseMismatch('<head><base href="/shop/"></head>', '/')).toContain('where it finds none: set base: \'/shop/\' in vite.config.ts,');
  });

  it('says nothing when they agree, however they are written', () => {
    expect(describeBaseMismatch('<head></head>', '/')).toBeUndefined();
    expect(describeBaseMismatch('<head><base href="/shop/"></head>', '/shop/')).toBeUndefined();
    expect(describeBaseMismatch('<head><base href="https://example.com/caff%C3%A8/"></head>', '/caffè/')).toBeUndefined();
  });

  it('says nothing for files following the page or on another host', () => {
    for (const base of ['./', '', 'https://cdn.example.com/shop/', '//cdn.example.com/shop/']) {
      expect(describeBaseMismatch('<head><base href="/store/"></head>', base)).toBeUndefined();
    }
  });
});
