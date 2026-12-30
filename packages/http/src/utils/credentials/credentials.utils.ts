import type { ServerPage } from '../../types/server-page.type';
import { cookiesFor } from '../page-cookies/page-cookies.utils';

/**
 * Tells whether a request the browser sends goes with credentials of the user: a `Cookie` or `Authorization` header, or
 * the cookies of its origin, whether there are any or not, which the code cannot know (`HttpOnly`).
 *
 * @param request - The request.
 * @param document - The document sending it.
 * @returns `true` when it does.
 */
export function isCredentialed(request: Request, document: Document): boolean {
  const { credentials } = request;
  return isSigned(request) || credentials === 'include' || credentials !== 'omit' && new URL(request.url).origin === document.location?.origin;
}

/**
 * Tells whether a request gives credentials itself.
 *
 * @param request - The request.
 * @returns `true` with a `Cookie` or `Authorization` header.
 */
function isSigned({ headers }: Request): boolean {
  return headers.has('cookie') || headers.has('authorization');
}

/**
 * Tells what the server knows of the credentials of a request.
 *
 * @param request - The request.
 * @param page - The page sending it.
 * @param own - The origin relative URLs are resolved against.
 * @param loaded - The origin the browser loads the page from, `undefined` when it is not known.
 * @param cookieOrigins - The origins of `withForwardedCookies`.
 * @returns Its origin and whether it is the `site`; the `cookie` of the page for its path; whether it is `signed`, giving
 *   credentials itself; whether it is `credentialed`, signed or one the browser may send cookies the server could not:
 *   those of another origin (`include`), or the ones of the site when the server cannot tell it from another origin, not
 *   knowing the one the browser loads the page from (`withServerOrigin` alone names where the server reaches its API);
 *   whether the cookies are `exchanged` with it (see {@link forwardsTo}), and whether the one of the page is `due` to it.
 */
export function credentialsOf(request: Request, page: ServerPage, own: string | undefined, loaded: string | undefined, cookieOrigins: readonly string[]): { readonly origin: string, readonly site: boolean, readonly cookie: string, readonly signed: boolean, readonly credentialed: boolean, readonly exchanged: boolean, readonly due: boolean } {
  const { origin, pathname } = new URL(request.url);
  const { credentials } = request;
  const cookie = cookiesFor(page, pathname);
  const site = origin === own || origin === loaded;
  const signed = isSigned(request);
  const exchanged = forwardsTo(site, origin, credentials, cookieOrigins);
  return {
    origin,
    site,
    cookie,
    signed,
    credentialed: signed || credentials === 'include' || !!cookie && !site && loaded === undefined && credentials !== 'omit',
    exchanged,
    due: !!cookie && !request.headers.has('cookie') && exchanged
  };
}

/**
 * Tells whether the server forwards the cookie of the page to a request, and gives the page the cookies of its answer, as
 * the browser would send and keep its cookies: to the site (the origin of `withServerOrigin`, or the one the browser
 * loads the page from) unless `credentials` is `omit`, to one of `withForwardedCookies`, another origin for the browser,
 * only with `include`.
 *
 * N.B. Deliberate: the cookie forwarded where the browser sends none would render for the user what the browser, sending
 * the request again, gets as a guest.
 *
 * @param site - Whether the request goes to the site.
 * @param origin - The origin of the request reaching `fetch`.
 * @param credentials - Its credentials mode.
 * @param cookieOrigins - The origins of `withForwardedCookies`.
 * @returns `true` when the cookies go both ways.
 */
function forwardsTo(site: boolean, origin: string, credentials: RequestCredentials, cookieOrigins: readonly string[]): boolean {
  return site ? credentials !== 'omit' : credentials === 'include' && cookieOrigins.includes(origin);
}
