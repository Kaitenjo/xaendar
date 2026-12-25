import { describe, expect, it } from 'vitest';
import { createTransformIndexHtmlHook } from './transform-index-html';

/**
 * Runs the hook as Vite does, in a build by default.
 */
const run = (state: Partial<Parameters<typeof createTransformIndexHtmlHook>[0]>, html: string, context: { path?: string, originalUrl?: string, server?: object } = {}): unknown =>
  createTransformIndexHtmlHook({ root: '/app', ...state }).call(undefined as never, html, { path: '/index.html', filename: '/index.html', ...context } as never);

describe('createTransformIndexHtmlHook()', () => {
  it('writes the language, the direction and the base of the build', () => {
    expect(run({ localeHtml: { lang: 'ar', dir: 'rtl', base: '/ar/' } }, '<html lang="en"><head></head></html>')).toBe('<html dir="rtl" lang="ar"><head><base href="/ar/"></head></html>');
  });

  it('leaves the page as it is without a locale', () => {
    expect(run({}, '<html lang="en"><head></head></html>')).toBe('<html lang="en"><head></head></html>');
  });

  it('writes the locale of the path of the page in an application holding every one, or leaves it to the build', () => {
    const state = { i18nRuntime: { sourceLocale: 'en', bases: { en: '/app/en/', ar: '/app/ar/' } } } as unknown as Parameters<typeof createTransformIndexHtmlHook>[0];

    expect(run(state, '<html><head></head></html>', { path: '/index.html', originalUrl: '/app/ar/about?x=1' })).toBe('<html lang="ar" dir="rtl"><head><base href="/app/ar/"></head></html>');
    expect(run(state, '<html><head></head></html>', { path: '/app/en/' })).toBe('<html lang="en" dir="ltr"><head><base href="/app/en/"></head></html>');
    expect(run(state, '<html><head></head></html>', { path: '/index.html' })).toBe('<html><head></head></html>');
  });

  it('writes the source locale when the URLs do not tell the one of the page, whose base stays', () => {
    const state = { i18nRuntime: { sourceLocale: 'en' } } as unknown as Parameters<typeof createTransformIndexHtmlHook>[0];

    expect(run(state, '<html><head></head></html>')).toBe('<html lang="en" dir="ltr"><head></head></html>');
  });

  it('makes the pages of the dev server load first the module letting it load them again', () => {
    const html = '<html><head></head></html>';

    expect(run({}, html, { server: {} })).toEqual({ html, tags: [{ tag: 'script', attrs: { type: 'module', src: '/@id/__x00__virtual:xaendar-reload' }, injectTo: 'head-prepend' }] });
  });

  it('starts the devtools in the pages of the dev server, before the application, with their option', () => {
    const { tags } = run({ devtools: true }, '<html></html>', { server: {} }) as { tags: Array<{ attrs: { src: string }, injectTo: string }> };

    expect(tags.map(({ attrs, injectTo }) => [attrs.src, injectTo])).toEqual([['/@id/__x00__virtual:xaendar-reload', 'head-prepend'], ['/@id/__x00__virtual:xaendar-devtools', 'head-prepend']]);
  });

  it('links the stylesheets of the design tokens in their order, by the URLs of the sources', () => {
    const tokenFiles = ['/ws/node_modules/@acme/ui/tokens.css', '/ws/app/src/tokens.css'];
    const links = (server?: object) => (run({ tokenFiles, root: '/ws/app' }, '<html></html>', { server }) as { tags: Array<{ tag: string, attrs: object, injectTo: string }> }).tags.filter(({ tag }) => tag === 'link');

    expect(links()).toEqual([
      { tag: 'link', attrs: { rel: 'stylesheet', href: '/ws/node_modules/@acme/ui/tokens.css' }, injectTo: 'head-prepend' },
      { tag: 'link', attrs: { rel: 'stylesheet', href: '/src/tokens.css' }, injectTo: 'head-prepend' }
    ]);
    expect(links({}).map(({ attrs }) => (attrs as { href: string }).href)).toEqual(['/@fs/ws/node_modules/@acme/ui/tokens.css', '/src/tokens.css']);
  });
});
