import type { HttpFeature } from '../../types/http-feature.type';
import { SERVER } from '../../utils/build-flags/build-flags.utils';
import { originOf } from '../../utils/origin/origin.utils';
import { warnInBrowser } from '../../utils/warn-in-browser/warn-in-browser.utils';

/**
 * Gives the origin the server resolves relative URLs against and forwards the cookies of the request of its page to,
 * in place of `ssr.origin` (and, on the development server, of the address it listens on): the address the server
 * reaches its API by (`http://localhost:3000`, an internal host), whichever the public one. The browser keeps the
 * `<base href>` of the page.
 *
 * Given in the entry of the server alone (`entry-server.ts`): the browser ignores it, with a warning in development,
 * and its JavaScript may show the address to everyone.
 *
 * @param origin - The origin, `http:` or `https:`; a path is ignored, the one of the `<base href>` applies.
 * @returns The feature.
 * @throws A `TypeError` for a relative URL or another scheme.
 * @example
 * await provideRoot([...provideHttp(withServerOrigin(process.env.API_ORIGIN ?? 'http://localhost:3000'))]);
 */
export function withServerOrigin(origin: string): HttpFeature {
  if (!SERVER) {
    warnInBrowser('withServerOrigin');
    return {};
  }

  return { origin: originOf(origin, 'withServerOrigin()') };
}
