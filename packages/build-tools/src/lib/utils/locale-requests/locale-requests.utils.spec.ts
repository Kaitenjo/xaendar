import { describe, expect, it, vi } from 'vitest';
import { chooseRequestLocale, createLocaleMiddleware } from './locale-requests.utils';

/**
 * The locales of an application served below `/app/`.
 */
const RUNTIME = { sourceLocale: 'en', locales: ['en', 'it'], bases: { en: '/app/en/', it: '/app/it/' } };

/**
 * Sends a request to the middleware.
 *
 * @param url - Its path.
 * @param options - Its method and its headers, a page asked for by a browser reading Italian by default.
 * @returns The status and the headers of the answer with its body, `undefined` when it is left to the next middleware.
 */
function send(url: string, { method = 'GET', headers = { accept: 'text/html', 'accept-language': 'it-IT' } as Record<string, string>, original = true } = {}): unknown[] | undefined {
  const end = vi.fn();
  const writeHead = vi.fn(() => ({ end }));
  const next = vi.fn();
  // Vite leads the pages to index.html, keeping the URL asked for
  createLocaleMiddleware(RUNTIME)({ method, headers, url: original ? '/index.html' : url, originalUrl: original ? url : undefined } as never, { writeHead } as never, next);
  if (next.mock.calls.length) {
    expect(writeHead).not.toHaveBeenCalled();
    return undefined;
  }

  return [...writeHead.mock.calls[0] as unknown[], ...end.mock.calls[0]];
}

describe('createLocaleMiddleware()', () => {
  it('leads the root to the locale the user prefers, keeping the query', () => {
    expect(send('/app/?a=1')).toEqual([302, { Location: '/app/it/?a=1', Vary: 'Accept-Language' }]);
    expect(send('/app/index.html', { headers: {} })).toEqual([302, { Location: '/app/en/', Vary: 'Accept-Language' }]);
    expect(send('/app/', { method: 'HEAD', headers: { accept: '*/*' }, original: false })).toEqual([302, { Location: '/app/en/', Vary: 'Accept-Language' }]);
  });

  it('leads the path of a locale without its slash to the one with it', () => {
    expect(send('/app/it?a=1')).toEqual([308, { Location: '/app/it/?a=1' }]);
  });

  it('answers a page below no locale with a 404 telling the ones there are', () => {
    expect(send('/app/about')).toEqual([404, { 'Content-Type': 'text/plain; charset=utf-8' }, '/app/about is below no language of the application, served below /app/en/, /app/it/\n']);
    expect(send('//evil.com/about')).toEqual([404, expect.anything(), expect.stringContaining('/evil.com/about')]);
  });

  it('leaves the pages of a locale, and what is no page, to the next middleware', () => {
    expect(send('/app/it/about')).toBeUndefined();
    expect(send('/app/', { method: 'POST' })).toBeUndefined();
    expect(send('/app/', { headers: { accept: 'application/json' } })).toBeUndefined();
  });
});

describe('chooseRequestLocale()', () => {
  it('reads the locale of the path, with its base', () => {
    expect(chooseRequestLocale(RUNTIME, '/app/it/about?a=1', { cookie: 'locale=en' })).toEqual({ locale: 'it', base: '/app/it/' });
    expect(chooseRequestLocale(RUNTIME, '/about', {})).toEqual({ locale: 'en', base: '/app/en/' });
  });

  it('reads the cookie, then the language of the browser, when the URLs do not tell the locale', () => {
    const runtime = { ...RUNTIME, bases: undefined };

    expect(chooseRequestLocale(runtime, '/', { cookie: 'a=1; locale=it', 'accept-language': 'en' })).toEqual({ locale: 'it' });
    expect(chooseRequestLocale(runtime, '/', { cookie: 'locale=%69t', 'accept-language': 'en' })).toEqual({ locale: 'it' });
    expect(chooseRequestLocale(runtime, '/', { cookie: 'locale=fr', 'accept-language': 'it' })).toEqual({ locale: 'it' });
    expect(chooseRequestLocale(runtime, '/', { cookie: 'locale=', 'accept-language': 'it' })).toEqual({ locale: 'it' });
    expect(chooseRequestLocale(runtime, '/', {})).toEqual({ locale: 'en' });
  });
});
