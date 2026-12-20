import type { HttpInterceptor } from './http-interceptor.type';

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
   * server the one of the request).
   */
  readonly origin: string | undefined;
  /**
   * The origins the server forwards the cookies of the request of its page to, besides the one of the relative URLs.
   */
  readonly cookieOrigins: readonly string[];
};
