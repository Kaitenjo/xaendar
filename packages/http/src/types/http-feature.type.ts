import type { HttpInterceptor } from './http-interceptor.type';
import type { SendShared } from './send-shared.type';

/**
 * What a feature of `provideHttp` gives: `withInterceptors`, `withServerOrigin`, `withForwardedCookies`, `withSharedRequests`.
 */
export type HttpFeature = {
  /**
   * The interceptors it adds, after the ones of the features before it.
   */
  readonly interceptors?: readonly HttpInterceptor[];
  /**
   * The origin the server resolves relative URLs against: the one of the last feature giving one wins.
   */
  readonly origin?: string;
  /**
   * The origins the server forwards the cookies of the request of its page to, with `credentials: 'include'`, besides
   * the one it resolves relative URLs against.
   */
  readonly cookieOrigins?: readonly string[];
  /**
   * Creates what sends the equal requests of a document once, in place of `fetch`; `keep` tells whether the answers serve
   * the whole page, on the server.
   */
  readonly share?: (keep: boolean) => SendShared;
};
