import { describe, expect, it } from 'vitest';
import { createTransformIndexHtmlHook } from './transform-index-html';

/**
 * Runs the hook as Vite does, with the page only.
 */
const run = (state: Parameters<typeof createTransformIndexHtmlHook>[0], html: string): unknown => (createTransformIndexHtmlHook(state) as unknown as (html: string) => unknown)(html);

describe('createTransformIndexHtmlHook()', () => {
  it('writes the language, the direction and the base of the build', () => {
    expect(run({ localeHtml: { lang: 'ar', dir: 'rtl', base: '/ar/' } }, '<html lang="en"><head></head></html>')).toBe('<html dir="rtl" lang="ar"><head><base href="/ar/"></head></html>');
  });

  it('leaves the page as it is without a locale', () => {
    expect(run({}, '<html lang="en"><head></head></html>')).toBe('<html lang="en"><head></head></html>');
  });
});
