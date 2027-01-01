import type { Token } from '@xaendar/di';

/**
 * Injects into an interceptor the value of a token the root of the document gives (`provideRoot`): an interceptor is
 * called by the `HttpClient` of the document, not by an element.
 */
export type HttpInject = {
  /**
   * Injects the values of an array token, every provider's.
   */
  <Value extends readonly unknown[]>(token: Token<Value>, options: { readonly merge: true; readonly optional?: boolean }): Value;
  /**
   * Injects the value of a token.
   */
  <Value>(token: Token<Value>, options?: { readonly optional?: false; readonly merge?: false }): Value;
  /**
   * Injects the value of a token, `undefined` when no provider gives it: `optional` is `true`, or a condition.
   */
  <Value>(token: Token<Value>, options?: { readonly optional?: boolean; readonly merge?: false }): Value | undefined;
};

/**
 * Sends a request on to the next interceptor, `fetch` after the last one.
 */
export type HttpNext = (request: Request) => Promise<Response>;

/**
 * What an interceptor is called with besides the request.
 */
export type HttpContext = {
  /**
   * Injects the values of the root of the document.
   */
  readonly inject: HttpInject;
  /**
   * Whether the request goes with credentials, as it is given to the interceptor: a `Cookie` or `Authorization` header, or
   * the cookies of the visitor, which are not among its headers. In the browser, those of its origin, whether there are
   * any or not. On the server, the ones of the page, which the client adds after the interceptors: an answer kept in a
   * module, which every visitor shares there, is one of a request without credentials alone, and one that does not depend
   * on the language, which the client adds too.
   */
  readonly credentialed: boolean;
  /**
   * The request the page answers, on the server: what an interceptor passes on of it, as the address of the visitor an
   * API limits by, which the client never adds. `undefined` in the browser, and for a page without a request (one `xd
   * prerender` writes). It holds the `Cookie` of the visitor: pass on a header by its name, to the API alone, never all
   * of them. Its `Cookie` and its `Authorization`, passed on as they are, are treated as the cookies the client forwards:
   * taken off for a page whose `Cache-Control` lets a cache give it to others. Any other header of the visitor is for you
   * to keep out of such a page.
   */
  readonly pageRequest: Request | undefined;
};

/**
 * A function every request of the `HttpClient` goes through, in the order `withInterceptors` gives them: it changes
 * the request (a new `Request` from the one given), the response, or answers itself. It receives every request, the
 * ones to other origins too: one adding a token checks where the request goes, and one keeping the answers keeps them in a
 * class of the root, one per document, or leaves out the credentialed requests and the answers depending on the language
 * (see {@link HttpContext}), after the interceptors adding credentials. A signal it gives the new `Request`, as
 * `AbortSignal.timeout(5000)`, aborts it beside the one of the caller, which no interceptor takes off.
 *
 * @example
 * ```ts
 * const auth: HttpInterceptor = (request, next, { inject }) => {
 *   const token = inject(Session).token();
 *   if (!token || !request.url.startsWith('https://api.example.com/')) {
 *     return next(request);
 *   }
 *   const headers = new Headers(request.headers);
 *   headers.set('Authorization', `Bearer ${token}`);
 *   return next(new Request(request, { headers }));
 * };
 * ```
 */
export type HttpInterceptor = (request: Request, next: HttpNext, context: HttpContext) => Promise<Response>;
