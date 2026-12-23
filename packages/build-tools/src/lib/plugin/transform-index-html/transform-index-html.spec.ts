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

  it('writes the locale of the path of the page in an application holding every one, or leaves it to the build', () => {
    const state = { i18nRuntime: { sourceLocale: 'en', bases: { en: '/app/en/', ar: '/app/ar/' } } } as unknown as Parameters<typeof createTransformIndexHtmlHook>[0];
    const transform = createTransformIndexHtmlHook(state) as unknown as (html: string, context: { path: string, originalUrl?: string }) => unknown;

    expect(transform('<html><head></head></html>', { path: '/index.html', originalUrl: '/app/ar/about?x=1' })).toBe('<html lang="ar" dir="rtl"><head><base href="/app/ar/"></head></html>');
    expect(transform('<html><head></head></html>', { path: '/app/en/' })).toBe('<html lang="en" dir="ltr"><head><base href="/app/en/"></head></html>');
    expect(transform('<html><head></head></html>', { path: '/index.html' })).toBe('<html><head></head></html>');
  });

  it('writes the source locale when the URLs do not tell the one of the page, whose base stays', () => {
    const state = { i18nRuntime: { sourceLocale: 'en' } } as unknown as Parameters<typeof createTransformIndexHtmlHook>[0];

    expect(run(state, '<html><head></head></html>')).toBe('<html lang="en" dir="ltr"><head></head></html>');
  });
});
