import type { HttpFeature } from '../../types/http-feature.type';
import { originOf } from '../../utils/origin/origin.utils';

/**
 * Gives other origins the server forwards the `Cookie` header of the request of its page to, besides the one it
 * resolves relative URLs against: an API of the same site on another host (`https://api.example.com`), whose cookies
 * the browser sends. Only to a request with `credentials: 'include'`, as the browser sends its cookies to another
 * origin: the server renders then what the browser loads. Never an origin of someone else: it would receive the
 * session of the user.
 *
 * @param origins - The origins, `http:` or `https:`.
 * @returns The feature.
 * @throws A `TypeError` for a relative URL or another scheme.
 * @example
 * await provideRoot([...provideHttp(withForwardedCookies(['https://api.example.com']))]);
 */
export function withForwardedCookies(origins: readonly string[]): HttpFeature {
  return { cookieOrigins: origins.map(origin => originOf(origin, 'withForwardedCookies()')) };
}
