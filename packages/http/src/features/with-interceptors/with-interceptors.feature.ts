import type { HttpFeature } from '../../types/http-feature.type';
import type { HttpInterceptor } from '../../types/http-interceptor.type';

/**
 * Gives `provideHttp` interceptors every request of the `HttpClient` goes through, the first one called first, after
 * the ones of the features before it.
 *
 * @param interceptors - The interceptors.
 * @returns The feature.
 * @example
 * await provideRoot([...provideHttp(withInterceptors([auth, retry]))]);
 */
export function withInterceptors(interceptors: readonly HttpInterceptor[]): HttpFeature {
  return { interceptors };
}
