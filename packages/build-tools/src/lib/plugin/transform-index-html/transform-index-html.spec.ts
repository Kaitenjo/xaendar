import { describe, expect, it, vi } from 'vitest';
import { createTransformIndexHtmlHook } from './transform-index-html';

/**
 * Runs the hook as Vite does, in a build by default.
 */
const run = (state: Parameters<typeof createTransformIndexHtmlHook>[0], html: string, context: { bundle?: object, chunk?: object, path?: string, originalUrl?: string, server?: { config: { base: string } } } = {}): unknown =>
  createTransformIndexHtmlHook(state).call(undefined as never, html, { path: '/index.html', filename: '/index.html', ...context } as never);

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

  it('preloads in the page of a build the modules the application always loads as it starts', () => {
    const chunk = { type: 'chunk', fileName: 'assets/index-x.js', facadeModuleId: '/src/index.html', moduleIds: ['/src/main.ts'], imports: [] };
    const bundle = { [chunk.fileName]: chunk, 'assets/bootstrap-x.js': { type: 'chunk', fileName: 'assets/bootstrap-x.js', facadeModuleId: '/src/bootstrap.ts', moduleIds: ['/src/bootstrap.ts'], imports: [] } };
    const html = '<script type="module" crossorigin src="/app/assets/index-x.js"></script>';
    const startModules = new Map([['/src/index.html', ['/src/bootstrap.ts']]]);

    expect(run({ startModules }, html, { bundle, chunk })).toEqual({ html, tags: [{ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, href: '/app/assets/bootstrap-x.js' }, injectTo: 'head' }] });
    expect(run({ startModules }, html, { bundle, chunk: { ...chunk, facadeModuleId: '/src/other.html' } })).toBe(html);
    expect(run({ startModules }, html)).toBe(html);
  });

  it('warns once of a page rendered on the server whose <base href> is not the base of Vite, unless the URLs tell the locale', () => {
    const warn = vi.fn();
    const transform = (state: Parameters<typeof createTransformIndexHtmlHook>[0], ...paths: string[]): void => {
      const hook = createTransformIndexHtmlHook({ ssr: { entry: 'src/entry-server' }, base: '/shop/', ...state });
      paths.forEach(path => hook.call({ warn } as never, '<html><head></head></html>', { path, filename: path } as never));
    };

    transform({ localeHtml: { lang: 'it', dir: 'ltr', base: '/shop/' } }, '/index.html');
    transform({ i18nRuntime: { sourceLocale: 'en', bases: { en: '/shop/en/' } } as unknown as Parameters<typeof createTransformIndexHtmlHook>[0]['i18nRuntime'] }, '/index.html');
    transform({ ssr: undefined }, '/index.html');
    transform({}, '/other.html');
    expect(warn).not.toHaveBeenCalled();

    transform({}, '/index.html', '/index.html');
    expect(warn).toHaveBeenCalledOnce();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('write <base href="/shop/" /> first in the <head> of index.html'));
  });

  it('starts the devtools in the pages of the dev server, before the application, with their option', () => {
    const html = '<html><head></head></html>';
    const tags = (src: string): object => ({ html, tags: [{ tag: 'script', attrs: { type: 'module', src }, injectTo: 'head-prepend' }] });

    expect(run({ devtools: true }, html, { server: { config: { base: '/' } } })).toEqual(tags('/@id/__x00__virtual:xaendar-devtools'));
    expect(run({ devtools: true }, html, { server: { config: { base: '/app/' } } })).toEqual(tags('/app/@id/__x00__virtual:xaendar-devtools'));
    expect(run({}, html, { server: { config: { base: '/' } } })).toBe(html);
  });
});
