import { matchLocale, negotiateLocale, toSameOriginPath } from '@xaendar/common';
import type { IncomingMessage } from 'node:http';
import type { Connect } from 'vite';
import type { I18nRuntimeState } from '../../types/i18n-runtime-state.type';
import { findPathLocale } from '../i18n-runtime/i18n-runtime.utils';

/**
 * The cookie an application whose URLs do not tell the locale remembers the one of the user in, as the `server.ts` of
 * `xd new --i18n runtime` reads it.
 */
const LOCALE_COOKIE = /(?:^|;)\s*locale=([^;]*)/;

/**
 * Makes the middleware of the dev server leading the pages of an application holding every locale to the path of one, as its
 * server does in production: `/` answers a 302 to the locale the user prefers (`negotiateLocale` of `@xaendar/common`) with
 * `Vary: Accept-Language`, `/it` a 308 to `/it/`, and the page of a path below no locale a 404 telling the ones there are. It
 * comes after the middlewares of Vite serving the files, so that it only gets the pages.
 *
 * @param runtime - The locales of the application, their paths among them.
 * @returns The middleware.
 */
export function createLocaleMiddleware({ bases, locales, sourceLocale }: Required<Pick<I18nRuntimeState, 'bases' | 'locales' | 'sourceLocale'>>): Connect.NextHandleFunction {
  const root = bases[sourceLocale].slice(0, -`${sourceLocale}/`.length);
  return (request, response, next) => {
    const url = toSameOriginPath(request.originalUrl ?? request.url!);
    const [pathname] = url.split('?', 1);
    const search = url.slice(pathname.length);
    if (findPathLocale(bases, pathname) !== undefined || !isPageRequest(request)) {
      next();
      return;
    }

    if (pathname === root || pathname === `${root}index.html`) {
      const locale = negotiateLocale(request.headers['accept-language'], locales, sourceLocale);
      response.writeHead(302, { Location: bases[locale] + search, Vary: 'Accept-Language' }).end();
      return;
    }

    const path = `${pathname}/`;
    if (findPathLocale(bases, path) !== undefined) {
      response.writeHead(308, { Location: path + search }).end();
      return;
    }

    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end(`${pathname} is below no language of the application, served below ${locales.map(locale => bases[locale]).join(', ')}\n`);
  };
}

/**
 * Chooses the locale of a page the dev server renders on the server: the one of its path, or, when the URLs do not tell it, the
 * one the cookie `locale` remembers, else the one the `Accept-Language` header prefers.
 *
 * @param runtime - The locales of the application.
 * @param url - The path of the page, with its query.
 * @param headers - The headers of the request.
 * @returns The locale, and the path it is served from when the URLs tell it.
 */
export function chooseRequestLocale({ bases, locales, sourceLocale }: Pick<I18nRuntimeState, 'bases' | 'locales' | 'sourceLocale'>, url: string, headers: IncomingMessage['headers']): { readonly locale: string, readonly base?: string } {
  if (bases) {
    const locale = findPathLocale(bases, url) ?? sourceLocale;
    return { locale, base: bases[locale] };
  }

  const cookie = LOCALE_COOKIE.exec(headers.cookie ?? '')?.[1];
  return { locale: (cookie && matchLocale(cookie, locales)) || negotiateLocale(headers['accept-language'], locales, sourceLocale) };
}

/**
 * Tells whether a request may be answered with a page, as Vite does for a single-page application.
 *
 * @param request - The request.
 * @returns `true` for a `GET` or a `HEAD` accepting HTML, or anything.
 */
export function isPageRequest({ method, headers: { accept } }: IncomingMessage): boolean {
  return (method === 'GET' || method === 'HEAD') && (!accept || accept.includes('text/html') || accept.includes('*/*'));
}
