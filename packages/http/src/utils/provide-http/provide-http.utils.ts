import { inject, type ValueProvider } from '@xaendar/di';
import { HTTP_OPTIONS } from '../../tokens/http-options.token';
import { HTTP_SCOPE } from '../../tokens/http-scope.token';
import type { HttpFeature } from '../../types/http-feature.type';
import type { HttpInterceptor } from '../../types/http-interceptor.type';
import type { HttpOptions } from '../../types/http-options.type';
import { readRootWith } from '../scope/scope.utils';

/**
 * Gives the providers of the `HttpClient` of an application, for `provideRoot`: its features merged, the interceptors
 * of each in their order, the origin of the last one giving one. Without it the client still works, with no
 * interceptor and the origin of `ssr.origin`.
 *
 * @param features - `withInterceptors`, `withServerOrigin`, `withForwardedCookies`, `withSharedRequests`.
 * @returns The providers.
 * @example
 * await provideRoot([...provideHttp(withInterceptors([auth]), withServerOrigin('http://localhost:3000')), ...providers]);
 */
export function provideHttp(...features: readonly HttpFeature[]): readonly [ValueProvider<HttpOptions>] {
  readRootWith(document => inject(document, HTTP_SCOPE));
  let interceptors: readonly HttpInterceptor[] = [];
  let origin: string | undefined;
  let cookieOrigins: readonly string[] = [];
  let share: HttpOptions['share'];
  for (const feature of features) {
    interceptors = feature.interceptors ? interceptors.concat(feature.interceptors) : interceptors;
    origin = feature.origin ?? origin;
    cookieOrigins = feature.cookieOrigins ? cookieOrigins.concat(feature.cookieOrigins) : cookieOrigins;
    share = feature.share ?? share;
  }

  return [{ token: HTTP_OPTIONS, value: { interceptors, origin, cookieOrigins, share } }];
}
