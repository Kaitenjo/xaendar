import type { HttpNext } from './http-interceptor.type';
import type { HttpOptions } from './http-options.type';
import type { SendShared } from './send-shared.type';

/**
 * What the server knows of the requests of a page as its interceptors receive them.
 */
export type InterceptedPage = {
  /**
   * Tells whether a request goes with credentials.
   */
  readonly isCredentialed: (request: Request) => boolean;
  /**
   * Called with a request an interceptor answered without calling `next`, and its answer: it never reaches `fetch`,
   * where the others are judged.
   */
  readonly answeredBy: (request: Request, response: Response) => void;
};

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
   * Puts the interceptors before the last step, `undefined` for an `httpRequest()` of an application without
   * `provideHttp`, whose bundle leaves out what they need. Each request an interceptor receives is added to `held`, what
   * the abort of the request goes through. `page` is `undefined` out of the server.
   */
  readonly intercept?: (last: HttpNext, held: unknown[], page: InterceptedPage | undefined) => HttpNext;
  /**
   * Calls `fetch`, or gives the answer of an equal request of the document, `undefined` without `withSharedRequests`.
   */
  readonly shared?: SendShared | undefined;
  /**
   * Aborts the requests still running once the page is over, on the server only: called by the root of its document.
   */
  readonly [Symbol.dispose]?: (() => void) | undefined;
};
