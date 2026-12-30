import type { HttpFeature } from '../../types/http-feature.type';
import { SERVER } from '../../utils/build-flags/build-flags.utils';
import { originOf } from '../../utils/origin/origin.utils';
import { warnInBrowser } from '../../utils/warn-in-browser/warn-in-browser.utils';

/**
 * Gives other origins the server forwards the `Cookie` header of the request of its page to, besides the one it
 * resolves relative URLs against: an API of the same site on another host (`https://api.example.com`), whose cookies
 * the browser sends. Only to a request with `credentials: 'include'`, as the browser sends its cookies to another
 * origin: the server renders then what the browser loads. Never an origin of someone else: it would receive the
 * session of the user.
 *
 * Given in the entry of the server alone (`entry-server.ts`): the browser ignores it, with a warning in development,
 * and its JavaScript may show the origins to everyone.
 *
 * @param origins - The origins, `http:` or `https:`.
 * @returns The feature.
 * @throws A `TypeError` for a relative URL or another scheme.
 * @example
 * await provideRoot([...provideHttp(withForwardedCookies(['https://api.example.com']))]);
 */
export function withForwardedCookies(origins: readonly string[]): HttpFeature {
  if (!SERVER) {
    warnInBrowser('withForwardedCookies');
    return {};
  }

  return { cookieOrigins: origins.map(origin => originOf(origin, 'withForwardedCookies()')) };
}
