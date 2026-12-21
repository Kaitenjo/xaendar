import type { HttpFeature } from '../../types/http-feature.type';
import { originOf } from '../../utils/origin/origin.utils';

/**
 * Gives the origin the server resolves relative URLs against and forwards the cookies of the request of its page to,
 * in place of `ssr.origin` (and, on the development server, of the origin of the request): the address the server reaches its API
 * by (`http://localhost:3000`, an internal host), whichever the public one. The browser keeps the `<base href>` of the
 * page.
 *
 * @param origin - The origin, `http:` or `https:`; a path is ignored, the one of the `<base href>` applies.
 * @returns The feature.
 * @throws A `TypeError` for a relative URL or another scheme.
 * @example
 * await provideRoot([...provideHttp(withServerOrigin(process.env.API_ORIGIN ?? 'http://localhost:3000'))]);
 */
export function withServerOrigin(origin: string): HttpFeature {
  return { origin: originOf(origin, 'withServerOrigin()') };
}
