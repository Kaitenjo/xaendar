import type { HttpNext } from './http-interceptor.type';
import type { HttpOptions } from './http-options.type';

/**
 * What the requests of a document are sent with.
 */
export type HttpScope = {
  /**
   * The document.
   */
  readonly document: Document;
  /**
   * The options `provideHttp` gave.
   */
  readonly options: HttpOptions;
  /**
   * Aborted once the page is over, on the server only.
   */
  readonly over?: AbortSignal | undefined;
  /**
   * Puts the interceptors before the last step, `undefined` for an `httpResource` of an application without
   * `provideHttp`, whose bundle leaves out what they need. Each request an interceptor receives is added to `held`, what
   * the abort of the request goes through. `isCredentialed` tells whether a request of a page goes with
   * credentials, `undefined` out of the server.
   */
  readonly intercept?: (last: HttpNext, held: unknown[], isCredentialed: ((request: Request) => boolean) | undefined) => HttpNext;
  /**
   * Aborts the requests still running once the page is over, on the server only: called by the root of its document.
   */
  readonly [Symbol.dispose]?: (() => void) | undefined;
};
