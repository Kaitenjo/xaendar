import { inject, ProvideIn, type InjectOptions, type Token } from '@xaendar/di';
import { DOCUMENT } from '../../tokens/document.token';
import { HTTP_OPTIONS } from '../../tokens/http-options.token';
import type { HttpContext, HttpInject, HttpNext } from '../../types/http-interceptor.type';
import type { HttpOptions } from '../../types/http-options.type';
import type { HttpRequest } from '../../types/http-request.type';
import type { ServerPage } from '../../types/server-page.type';
import { DEV, SERVER, SITE_ORIGIN } from '../../utils/build-flags/build-flags.utils';
import { prepareRequest, type PreparedRequest } from '../../utils/request/request.utils';
import { readJson, readText } from '../../utils/response/response.utils';

/**
 * The key under which `@xaendar/ssr` gives the document of a page its {@link ServerPage}.
 */
const PAGE = Symbol.for('xaendar.page');

/**
 * The key of the mark, on `globalThis`, that the server rendering of the development server of `@xaendar/build-tools`
 * sets before it renders a page: only there is the origin of the request read.
 *
 * N.B. Deliberate: not {@link DEV} alone, which a build tells by its mode (`vite build --mode staging` is not
 * `production`) and which a server answering the public would then trust.
 */
const DEV_SERVER = Symbol.for('xaendar.devServer');

/**
 * Sends a prepared request (see {@link HttpClient}), for `httpResource`.
 */
export const SEND = Symbol('send');

/**
 * What {@link HttpClient}'s `[SEND]` gives: the response, and on the server whether its value may be written into the
 * page.
 */
export type Sent = {
  /**
   * The response.
   */
  readonly response: Response;
  /**
   * Tells whether the value of the response may be written into the page for the browser, called once the page is
   * rendered, whose code may set its `Cache-Control` until then; `undefined` in the browser.
   */
  readonly transferable: (() => boolean) | undefined;
};

/**
 * Sends the requests of a document through the interceptors `provideHttp` gives (`withInterceptors`), then `fetch`:
 * one per document, created by the root the first time it is injected (`inject(this.element, HttpClient)`, or in a
 * service `inject(HttpClient)`), without `provideHttp` too. Relative URLs are resolved against the `<base href>` of the
 * page.
 *
 * On the server, in the document of a page `@xaendar/ssr` renders: relative URLs are resolved against the origin of the
 * site, `withServerOrigin` or else `ssr.origin` (on the development server the origin of the request), never the
 * `Host` the request names elsewhere, which anyone writes (a request without such an origin throws); the `Cookie`
 * header of the request of the page is forwarded to the site (that origin, and `ssr.origin`, the one the browser loads
 * the page from) and, with `credentials: 'include'`, to the ones of `withForwardedCookies` only, as the browser sends
 * its cookies, never another header; the requests are aborted with the page, and once the page is over (the root of
 * its document disposed): their promises then never settle, as nothing is left to read them.
 *
 * @example
 * ```ts
 * \@ProvideIn('root')
 * export class Cart {
 *   private readonly _http = inject(HttpClient);
 *   public add(id: string): Promise<CartLine> {
 *     return this._http.json<CartLine>({ url: 'api/cart', method: 'POST', body: { id } });
 *   }
 * }
 * ```
 */
export class HttpClient {
  static {
    // Created by the root without a provider, as a class decorated with @ProvideIn('root')
    ProvideIn('root')(this);
  }

  /**
   * The document whose root created the client.
   */
  private readonly _document = inject(DOCUMENT);
  /**
   * The options `provideHttp` gave.
   */
  private readonly _options: HttpOptions = inject(HTTP_OPTIONS);
  /**
   * Aborts the requests of a page on the server once it is over, `undefined` in the browser.
   */
  private readonly _controller = SERVER ? new AbortController() : undefined;
  /**
   * What the interceptors receive.
   */
  private readonly _context: HttpContext = { inject: ((token: Token<unknown>, options?: InjectOptions) => inject(this._document, token, options as never)) as HttpInject };

  /**
   * Sends a request.
   *
   * @param request - The request, or the URL of a `GET`.
   * @param signal - Aborts the request.
   * @returns A promise of the response, whatever its status; rejected when no response comes (the network, an abort).
   */
  public fetch(request: string | HttpRequest, signal?: AbortSignal): Promise<Response> {
    return this._whilePage(this[SEND](prepareRequest(request), signal).then(responseOf));
  }

  /**
   * Sends a request and reads the body of its response as JSON.
   *
   * @template Value - The type of the value, as the server answers it: nothing checks it.
   * @param request - The request, or the URL of a `GET`.
   * @param signal - Aborts the request.
   * @returns A promise of the value, `undefined` for an empty body; rejected with an `HttpError` for a status out of
   *   200-299.
   */
  public json<Value = unknown>(request: string | HttpRequest, signal?: AbortSignal): Promise<Value> {
    return this._whilePage(this.fetch(request, signal).then(readJson)) as Promise<Value>;
  }

  /**
   * Sends a request and reads the body of its response as text.
   *
   * @param request - The request, or the URL of a `GET`.
   * @param signal - Aborts the request.
   * @returns A promise of the text; rejected with an `HttpError` for a status out of 200-299.
   */
  public text(request: string | HttpRequest, signal?: AbortSignal): Promise<string> {
    return this._whilePage(this.fetch(request, signal).then(readText));
  }

  /**
   * Sends a prepared request through the interceptors.
   *
   * @param request - The request.
   * @param signal - Aborts it.
   * @returns A promise of the response and of what tells whether its value may be written into the page.
   * @throws When the server cannot resolve a relative URL.
   */
  public async [SEND](request: PreparedRequest, signal: AbortSignal | undefined): Promise<Sent> {
    const page = SERVER ? (this._document as unknown as { readonly [PAGE]?: ServerPage })[PAGE] : undefined;
    const options = this._options;
    let url: URL;
    let aborted = signal;
    // On the server: the origin the browser loads the page from, the one relative URLs are resolved against (the same
    // without withServerOrigin), and the cookie of the page
    let loaded: string | undefined;
    let own: string | undefined;
    let cookie: string | null | undefined;
    if (SERVER && page) {
      loaded = DEV && (globalThis as Record<symbol, unknown>)[DEV_SERVER] === true ? requestOrigin(page) ?? SITE_ORIGIN : SITE_ORIGIN;
      own = options.origin ?? loaded;
      url = serverUrl(request.url, page, own);
      cookie = page.request?.headers.get('cookie');
      const signals = [this._controller!.signal];
      if (signal) {
        signals.push(signal);
      }

      if (page.signal) {
        signals.push(page.signal);
      }

      aborted = signals.length === 1 ? signals[0] : AbortSignal.any(signals);
    } else {
      url = new URL(request.url, (this._document as Document).baseURI);
    }

    // `duplex` required by fetch for a body that is a stream, ignored for any other
    const sent = new Request(url, { method: request.method, headers: request.headers as [string, string][], body: request.body, credentials: request.credentials, signal: aborted, duplex: 'half' } as RequestInit);
    let credentialed = false;
    let forwarded = false;
    let next: HttpNext = reaching => {
      if (SERVER && page) {
        const origin = new URL(reaching.url).origin;
        const { credentials } = reaching;
        const site = origin === own || origin === loaded;
        // Credentials the request gives itself, or ones the browser may send that the server could not: the cookies of
        // another origin (`include`), the ones of the site when the server cannot tell it from another origin, not
        // knowing the one the browser loads the page from (withServerOrigin alone names where the server reaches its API)
        credentialed = reaching.headers.has('cookie') || reaching.headers.has('authorization') || credentials === 'include' || !!cookie && !site && loaded === undefined && credentials !== 'omit';
        // N.B. Deliberate: the cookie added to the request reaching fetch, after the interceptors, whose URL decides it:
        // an interceptor sending the request elsewhere (`new Request(other, request)` keeps its headers) would carry it
        forwarded = !!cookie && !reaching.headers.has('cookie') && forwardsTo(site, origin, credentials, options.cookieOrigins);
        if (forwarded) {
          const headers = new Headers(reaching.headers);
          headers.set('cookie', cookie!);
          reaching = new Request(reaching, { headers });
        }
      }

      return fetch(reaching);
    };

    const { interceptors } = this._options;
    for (let i = interceptors.length - 1; i >= 0; i--) {
      const interceptor = interceptors[i];
      const after = next;
      next = intercepted => interceptor(intercepted, after, this._context);
    }

    const response = await next(sent);
    // N.B. Deliberate: the cookie of the page does not keep the value out of it. Any cookie would (the one of a consent
    // banner, of the language), the browser asking again for what the page, sent to this visitor alone, already shows
    return { response, transferable: SERVER && page ? () => !credentialed && !(forwarded && isShared(page)) : undefined };
  }

  /**
   * Gives what a request answers, never settling once the page it belongs to is over on the server, which aborted it.
   *
   * N.B. Deliberate: rejected, the request a component makes without waiting for it (`onInit() { this.http.json(…).then(…) }`)
   * would be an unhandled rejection, which ends the process of Node: any page answered before its request does, or left by
   * its visitor, would stop the server for everyone.
   *
   * @template Value - The type of the answer.
   * @param answer - The answer.
   * @returns The answer, itself in the browser.
   */
  private _whilePage<Value>(answer: Promise<Value>): Promise<Value> {
    if (!SERVER) {
      return answer;
    }

    return answer.catch(error => {
      const page = (this._document as unknown as { readonly [PAGE]?: ServerPage })[PAGE];
      if (this._controller!.signal.aborted || page?.signal?.aborted) {
        return new Promise<Value>(() => undefined);
      }

      throw error;
    });
  }

  /**
   * Aborts the requests still running, once the page is over on the server: the root of its document disposes of the
   * client.
   */
  public [Symbol.dispose](): void {
    this._controller?.abort();
  }
}

/**
 * Gives the response a request got.
 *
 * @param sent - What the request got.
 * @returns The response.
 */
function responseOf(sent: Sent): Response {
  return sent.response;
}

/**
 * Tells whether the server forwards the cookie of the page to a request, as the browser would send its cookies: to the
 * site (the origin of `withServerOrigin`, or the one the browser loads the page from) unless `credentials` is `omit`,
 * to one of `withForwardedCookies`, another origin for the browser, only with `include`.
 *
 * N.B. Deliberate: the cookie forwarded where the browser sends none would render for the user what the browser, sending
 * the request again, gets as a guest.
 *
 * @param site - Whether the request goes to the site.
 * @param origin - The origin of the request reaching `fetch`.
 * @param credentials - Its credentials mode.
 * @param cookieOrigins - The origins of `withForwardedCookies`.
 * @returns `true` when the cookie is forwarded.
 */
function forwardsTo(site: boolean, origin: string, credentials: RequestCredentials, cookieOrigins: readonly string[]): boolean {
  return site ? credentials !== 'omit' : credentials === 'include' && cookieOrigins.includes(origin);
}

/**
 * Tells whether a cache may give a page to other visitors than the one it is rendered for: its `Cache-Control` says
 * neither `private` nor `no-store`. A page without one is not shared: the server of the project sends it as private.
 *
 * @param page - The page, rendered.
 * @returns `true` when other visitors may receive it.
 */
function isShared(page: ServerPage): boolean {
  for (const name in page.headers) {
    if (name.toLowerCase() === 'cache-control') {
      return !isPrivate(String(page.headers[name]));
    }
  }

  return false;
}

/**
 * Tells whether a `Cache-Control` keeps a response for one visitor. `private="Set-Cookie"`, which keeps that header
 * alone, does not.
 *
 * @param cacheControl - The value of the header.
 * @returns `true` for `private` and `no-store`.
 */
function isPrivate(cacheControl: string): boolean {
  return /(?:^|,)\s*(?:private|no-store)\s*(?:,|$)/i.test(cacheControl);
}

/**
 * Gives the origin of the request of a page, which its `Host` header names: only the development server reads it.
 *
 * @param page - The page.
 * @returns The origin, `undefined` without a request.
 */
function requestOrigin(page: ServerPage): string | undefined {
  return page.request && new URL(page.request.url).origin;
}

/**
 * Resolves the URL of a request on the server.
 *
 * @param url - The URL, as the request gives it.
 * @param page - The page.
 * @param origin - The origin of the site, `undefined` when none is known.
 * @returns The absolute URL.
 * @throws For a relative URL without an origin of the site.
 */
function serverUrl(url: string, page: ServerPage, origin: string | undefined): URL {
  if (URL.canParse(url)) {
    return new URL(url);
  }

  if (origin === undefined) {
    throw new Error(`@xaendar/http: the server resolves the relative URL "${url}" against the origin of the site, which the project does not give: set "ssr.origin" in xaendar.json, or give provideHttp(withServerOrigin('https://…'))`);
  }

  return new URL(url, new URL(page.base, origin));
}
