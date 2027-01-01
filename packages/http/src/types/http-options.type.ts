import type { HttpInterceptor } from './http-interceptor.type';
import type { SendShared } from './send-shared.type';

/**
 * The options of the `HttpClient` of a document, merged by `provideHttp` from its features.
 */
export type HttpOptions = {
  /**
   * The interceptors, the first one called first.
   */
  readonly interceptors: readonly HttpInterceptor[];
  /**
   * The origin the server resolves relative URLs against, `undefined` for the one of `ssr.origin` (on the development
   * server the address it listens on).
   */
  readonly origin: string | undefined;
  /**
   * The origins the server forwards the cookies of the request of its page to with `credentials: 'include'`, besides
   * the site (the origin of the relative URLs and the one the browser loads the page from).
   */
  readonly cookieOrigins: readonly string[];
  /**
   * Creates what sends the equal requests of a document once (see `HttpFeature`), `undefined` without
   * `withSharedRequests`.
   */
  readonly share?: ((keep: boolean) => SendShared) | undefined;
};
