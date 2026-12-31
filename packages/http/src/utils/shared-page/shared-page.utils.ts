import type { ServerPage } from '../../types/server-page.type';
import { DEV } from '../build-flags/build-flags.utils';

/**
 * The headers telling a cache whether to keep a page: `Cache-Control`, and the ones read in its place, by a CDN
 * (`CDN-Cache-Control` and the ones with the name of a vendor, RFC 9213, `Surrogate-Control`, the `Edge-Control` of
 * Akamai) or by nginx (`X-Accel-Expires`).
 */
const CACHE_HEADER = /^(?:(?:.+-)?cache-control|surrogate-control|edge-control|x-accel-expires)$/i;

/**
 * Tells whether other visitors may receive a page than the one it is rendered for: it answers no request (`xd
 * prerender`), or one of its headers for the caches, saying neither `private` nor `no-store`, lets one keep it. A page
 * answering a request without such a header is not shared: the server of the project sends it as private.
 *
 * @param page - The page, whose router writes the `Cache-Control` of its routes before what they show is asked for.
 * @returns `true` when other visitors may receive it, never for a page {@link keepForVisitor} keeps.
 */
export function isShared(page: ServerPage): boolean {
  return !page.request || !page.beforeSend && sharingHeader(page) !== undefined;
}

/**
 * Keeps for its visitor a page about to hold what the API gives them alone: the answer to their cookies, a cookie it
 * sets, a text in their language. A guard, or an initializer of the root, asks before the page has the `Cache-Control`
 * of its route, and what they keep in a service may show anywhere in the page: one letting a cache keep it is then
 * replaced by `no-store`.
 *
 * @param page - The page, not shared.
 * @param url - The URL of the request, for the warning in development.
 * @param remedy - What to give the request for the page to stay in the caches, for the warning too.
 */
export function keepForVisitor(page: ServerPage, url: string, remedy = 'credentials: \'omit\' if its answer is the same for everyone'): void {
  page.beforeSend ??= () => {
    const sharing = sharingHeader(page);
    if (sharing === undefined) {
      return;
    }

    if (DEV) {
      console.warn(`@xaendar/http: ${new URL(page.request!.url).pathname} is sent with Cache-Control: no-store in place of ${sharing}: ${page.headers![sharing]}, since a guard or an initializer requested ${url} for its visitor, whose answer a cache would give to others. Give the request ${remedy}, or send it from a component`);
    }

    const headers: ServerPage['headers'] = { 'cache-control': 'no-store' };
    for (const name in page.headers) {
      if (!CACHE_HEADER.test(name)) {
        headers[name] = page.headers[name];
      }
    }

    page.headers = headers;
  };
}

/**
 * Tells whether a header for the caches keeps a response for one visitor. `private="Set-Cookie"`, which keeps that
 * header alone, does not.
 *
 * @param value - The value of the header.
 * @returns `true` for `private`, `no-store` and the `0` of `X-Accel-Expires`, whose value is a time.
 */
export function isPrivate(value: string): boolean {
  return /(?:^|,)\s*(?:private|no-store|0)\s*(?:,|$)/i.test(value);
}

/**
 * Finds the header of a page letting a cache give it to others.
 *
 * @param page - The page.
 * @returns The name of the first one, `undefined` without any.
 */
function sharingHeader(page: ServerPage): string | undefined {
  for (const name in page.headers) {
    if (CACHE_HEADER.test(name) && !isPrivate(String(page.headers[name]))) {
      return name;
    }
  }

  return undefined;
}
