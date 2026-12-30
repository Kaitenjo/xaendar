import { inject, ProvideIn, type InjectOptions, type Token } from '@xaendar/di';
import { DOCUMENT } from '../../tokens/document.token';
import { HTTP_OPTIONS } from '../../tokens/http-options.token';
import type { HttpInject, HttpNext } from '../../types/http-interceptor.type';
import type { HttpOptions } from '../../types/http-options.type';
import type { HttpRequest } from '../../types/http-request.type';
import type { ServerPage } from '../../types/server-page.type';
import { DEV, SERVER, SITE_ORIGIN } from '../../utils/build-flags/build-flags.utils';
import { isTransferable, type ReachedRequest } from '../../utils/is-transferable/is-transferable.utils';
import { addCookies, cookiesFor } from '../../utils/page-cookies/page-cookies.utils';
import { prepareRequest, type PreparedRequest } from '../../utils/request/request.utils';
import { readJson, readText } from '../../utils/response/response.utils';
import { pageOf } from '../../utils/server-page/server-page.utils';
import { isShared, keepForVisitor } from '../../utils/shared-page/shared-page.utils';

/**
 * The key of the mark, on `globalThis`, that the server rendering of the development server of `@xaendar/build-tools`
 * sets before it renders a page: only there is the origin of the request read.
 *
 * N.B. Deliberate: not {@link DEV} alone, which a build tells by its mode (`vite build --mode staging` is not
 * `production`) and which a server answering the public would then trust.
 */
const DEV_SERVER = Symbol.for('xaendar.devServer');

/**
 * The header marking the requests a page sends to the site while the server renders it: one no API answers reaches the
 * server of the pages (`createRequestHandler` of `@xaendar/common/node`, the development server), which would render
 * another page sending it again, endlessly.
 */
const PAGE_REQUEST = 'x-xaendar-page';

/**
 * The methods of a response reading its body.
 */
const BODY_READERS = ['arrayBuffer', 'blob', 'bytes', 'formData', 'json', 'text'] as const;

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
 * The class of the {@link RootHttpClient}, exported under this name.
 */
class HttpClient {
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
   * Injects for the interceptors the values of the root of the document.
   */
  private readonly _inject = ((token: Token<unknown>, options?: InjectOptions) => inject(this._document, token, options as never)) as HttpInject;

  /**
   * Sends a request.
   *
   * @param request - The request, or the URL of a `GET`.
   * @param signal - Aborts the request.
   * @returns A promise of the response, whatever its status; rejected when no response comes (the network, an abort) and
   *   when the request cannot be sent (a body that cannot be written as JSON, a URL that is not valid).
   */
  public fetch(request: string | HttpRequest, signal?: AbortSignal): Promise<Response> {
    return this._whilePage(this._prepared(request, signal).then(SERVER ? ({ response }) => holdBody(response, answer => this._whilePage(answer)) : responseOf));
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
   * Prepares a request and sends it: in the promise, so that what cannot be written rejects it as any failure does,
   * instead of throwing past the `catch` and the `finally` of the caller.
   *
   * @param request - The request, or the URL of a `GET`.
   * @param signal - Aborts the request.
   * @returns What {@link SEND} gives.
   */
  private async _prepared(request: string | HttpRequest, signal: AbortSignal | undefined): Promise<Sent> {
    return this[SEND](prepareRequest(request), signal);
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
    const page = SERVER ? pageOf(this._document) : undefined;
    const options = this._options;
    let url: URL;
    let aborted = signal;
    // On the server: the origin the browser loads the page from, the one relative URLs are resolved against (the same
    // without withServerOrigin), the languages of the visitor of the page
    let loaded: string | undefined;
    let own: string | undefined;
    let language: string | null | undefined;
    if (SERVER && page) {
      loaded = DEV && (globalThis as Record<symbol, unknown>)[DEV_SERVER] === true ? requestOrigin(page) ?? SITE_ORIGIN : SITE_ORIGIN;
      own = options.origin ?? loaded;
      url = serverUrl(request.url, page, own, loaded);
      language = page.request?.headers.get('accept-language');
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
    // An interceptor may call `next` again: the answer it gives may hold what any of them received
    const reached: ReachedRequest[] = [];
    // N.B. Every step is async: what one throws rejects the `next` of the interceptor before it, whose `finally` runs
    let next: HttpNext = async reaching => {
      if (SERVER && page) {
        // N.B. Deliberate: the cookie added to the request reaching fetch, after the interceptors, whose URL decides it:
        // an interceptor sending the request elsewhere (`new Request(other, request)` keeps its headers) would carry it
        const { origin, site, cookie, signed, credentialed, exchanged, due } = credentialsOf(reaching, page, own, loaded, options.cookieOrigins);
        // The page a cache gives to others is written for a guest: what this visitor alone sees, and their language,
        // would reach them all
        const shared = isShared(page);
        const forwarded = due && !shared;
        if (forwarded) {
          keepForVisitor(page, reaching.url);
        } else if (DEV && due) {
          console.warn(`@xaendar/http: ${reaching.url} is requested without the cookies of the visitor, since the Cache-Control of ${new URL(page.request!.url).pathname} lets a cache give the page to others: it shows what a guest gets, and the browser sends the request again. Give the request credentials: 'omit' if its answer is the same for everyone, or the route a Cache-Control of private`);
        }

        const spoken = reaching.headers.has('accept-language');
        // A visitor sending none (a crawler) sends none with the requests of the page either
        const follows = !spoken && !shared && (site || options.cookieOrigins.includes(origin));
        // The site, or an origin the server cannot tell from it
        const toSite = site || loaded === undefined;
        const cookies = reaching.credentials !== 'omit' && toSite;
        const one: ReachedRequest = { credentialed, due, cookies, unset: false, language: spoken ? 'request' : follows ? 'page' : undefined };
        reached.push(one);
        if (toSite || forwarded || follows && language) {
          const headers = new Headers(reaching.headers);
          if (toSite) {
            headers.set(PAGE_REQUEST, '1');
          }

          if (forwarded) {
            headers.set('cookie', cookie);
          }

          if (follows && language) {
            headers.set('accept-language', language);
          }

          reaching = new Request(reaching, { headers });
        }

        const response = await fetch(reaching);
        if (response.headers.has('set-cookie')) {
          // Where the redirects led, no URL for a response the code made
          const from = new URL(response.url || reaching.url);
          const same = from.origin === origin;
          // N.B. Deliberate: never the cookies answering credentials the request gives itself, which may be the ones of
          // the server (a key of the API): the session they open is not of the visitor
          const added = exchanged && !signed && same && addCookies(page, response, from, site, loaded);
          one.unset = cookies && !added;
          if (DEV && page.sent && one.unset) {
            console.warn(`@xaendar/http: the cookies ${reaching.url} sets do not reach the browser, since the page was sent before the answer: remove stream: true from the httpResource requesting it`);
          }
        }

        return response;
      }

      return fetch(reaching);
    };

    const { interceptors } = options;
    for (let i = interceptors.length - 1; i >= 0; i--) {
      const interceptor = interceptors[i];
      const after = next;
      next = async intercepted => {
        const sending = SERVER && page && credentialsOf(intercepted, page, own, loaded, options.cookieOrigins);
        // The cookies a shared page keeps back count too: it may still become the page of its visitor (`keepForVisitor`)
        const credentialed = sending ? sending.credentialed || sending.due : isCredentialed(intercepted, this._document as Document);
        return interceptor(intercepted, after, { inject: this._inject, credentialed });
      };
    }

    const response = await next(sent);
    return { response, transferable: SERVER && page ? () => reached.every(one => isTransferable(page, response, one)) : undefined };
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
      if (this._controller!.signal.aborted || pageOf(this._document)?.signal?.aborted) {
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
 * its cookies; the `Accept-Language` of that request to the same origins, whatever the credentials, unless the request
 * gives one; never another header of the visitor. `X-Xaendar-Page` tells the server of the pages to render none for a
 * request to the site. The cookies those origins set in their answers join the ones the page sets, as if the browser had
 * received them, and go with the requests that follow. For a page a shared cache may keep neither are forwarded, its HTML
 * showing everyone what a guest gets, and no cookie is added; asked for what is of the visitor before its route gives it
 * such a `Cache-Control` (by a guard, an initializer), the page is sent with `no-store`. The requests are aborted with the
 * page, and once the page is over (the root of its document disposed): their promises, and the ones reading the
 * body of a response, its stream included, then never settle, as nothing is left to read them.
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
const RootHttpClient = /* @__PURE__ */ rootClass(HttpClient);

/**
 * The type of the {@link RootHttpClient}.
 */
type RootHttpClient = HttpClient;

export { RootHttpClient as HttpClient };

/**
 * Has the root create a class without a provider, as one decorated with `@ProvideIn('root')`.
 *
 * N.B. Deliberate: a call a bundler drops when nothing uses its result. A decorator, or a static block, keeps the class
 * and the injector in the bundle of whoever imports anything of the package.
 *
 * @template Target - The type of the class.
 * @param target - The class.
 * @returns The class.
 */
function rootClass<Target extends new () => unknown>(target: Target): Target {
  ProvideIn('root')(target);
  return target;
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
 * Tells whether a request the browser sends goes with credentials of the user: a `Cookie` or `Authorization` header, or
 * the cookies of its origin, whether there are any or not, which the code cannot know (`HttpOnly`).
 *
 * @param request - The request.
 * @param document - The document sending it.
 * @returns `true` when it does.
 */
function isCredentialed(request: Request, document: Document): boolean {
  const { credentials } = request;
  return isSigned(request) || credentials === 'include' || credentials !== 'omit' && new URL(request.url).origin === document.location?.origin;
}

/**
 * Tells whether a request gives credentials itself.
 *
 * @param request - The request.
 * @returns `true` with a `Cookie` or `Authorization` header.
 */
function isSigned({ headers }: Request): boolean {
  return headers.has('cookie') || headers.has('authorization');
}

/**
 * Tells what the server knows of the credentials of a request.
 *
 * @param request - The request.
 * @param page - The page sending it.
 * @param own - The origin relative URLs are resolved against.
 * @param loaded - The origin the browser loads the page from, `undefined` when it is not known.
 * @param cookieOrigins - The origins of `withForwardedCookies`.
 * @returns Its origin and whether it is the `site`; the `cookie` of the page for its path; whether it is `signed`, giving
 *   credentials itself; whether it is `credentialed`, signed or one the browser may send cookies the server could not:
 *   those of another origin (`include`), or the ones of the site when the server cannot tell it from another origin, not
 *   knowing the one the browser loads the page from (`withServerOrigin` alone names where the server reaches its API);
 *   whether the cookies are `exchanged` with it (see {@link forwardsTo}), and whether the one of the page is `due` to it.
 */
function credentialsOf(request: Request, page: ServerPage, own: string | undefined, loaded: string | undefined, cookieOrigins: readonly string[]): { readonly origin: string, readonly site: boolean, readonly cookie: string, readonly signed: boolean, readonly credentialed: boolean, readonly exchanged: boolean, readonly due: boolean } {
  const { origin, pathname } = new URL(request.url);
  const { credentials } = request;
  const cookie = cookiesFor(page, pathname);
  const site = origin === own || origin === loaded;
  const signed = isSigned(request);
  const exchanged = forwardsTo(site, origin, credentials, cookieOrigins);
  return {
    origin,
    site,
    cookie,
    signed,
    credentialed: signed || credentials === 'include' || !!cookie && !site && loaded === undefined && credentials !== 'omit',
    exchanged,
    due: !!cookie && !request.headers.has('cookie') && exchanged
  };
}

/**
 * Makes the methods reading the body of a response, its stream and its clones give what the client gives of an answer on the
 * server (see {@link HttpClient}): the body may end after the page, which aborts it, once the promise of the response is
 * already fulfilled.
 *
 * @param response - The response.
 * @param hold - Gives the promise to answer in place of the one reading the body.
 * @returns The response.
 */
function holdBody(response: Response, hold: <Value>(answer: Promise<Value>) => Promise<Value>): Response {
  for (const name of BODY_READERS) {
    const read = response[name] as (() => Promise<unknown>) | undefined;
    // `bytes` is not in every version of Node
    if (read) {
      Object.defineProperty(response, name, { configurable: true, writable: true, value: () => hold(read.call(response)) });
    }
  }

  let body: ReadableStream | undefined;
  Object.defineProperty(response, 'body', { configurable: true, get: () => bodyOf(response) && (body ??= holdStream(() => bodyOf(response)!, hold)) });
  const { clone } = response;
  Object.defineProperty(response, 'clone', { configurable: true, writable: true, value: () => holdBody(clone.call(response), hold) });
  return response;
}

/**
 * Gives the stream of the body of a response under the one {@link holdBody} shows: another one once it is cloned.
 *
 * @param response - The response.
 * @returns The stream, `null` without a body.
 */
function bodyOf(response: Response): ReadableStream | null {
  return Reflect.get(Object.getPrototypeOf(response) as Response, 'body', response) as ReadableStream | null;
}

/**
 * Gives a stream reading another one as {@link holdBody} reads a body: read by hand once the page is over, it waits
 * instead of failing.
 *
 * @param source - Gives the stream, which nothing locks until this one is read.
 * @param hold - Gives the promise to answer in place of the one reading a chunk.
 * @returns The stream.
 */
function holdStream(source: () => ReadableStream, hold: <Value>(answer: Promise<Value>) => Promise<Value>): ReadableStream {
  let reader: ReadableStreamDefaultReader | undefined;
  return new ReadableStream({
    async pull(controller) {
      reader ??= source().getReader();
      const { done, value } = await hold(reader.read());
      if (done) {
        controller.close();
      } else {
        controller.enqueue(value);
      }
    },
    cancel: reason => reader ? reader.cancel(reason) : source().cancel(reason)
  }, { highWaterMark: 0 });
}

/**
 * Tells whether the server forwards the cookie of the page to a request, and gives the page the cookies of its answer, as
 * the browser would send and keep its cookies: to the site (the origin of `withServerOrigin`, or the one the browser
 * loads the page from) unless `credentials` is `omit`, to one of `withForwardedCookies`, another origin for the browser,
 * only with `include`.
 *
 * N.B. Deliberate: the cookie forwarded where the browser sends none would render for the user what the browser, sending
 * the request again, gets as a guest.
 *
 * @param site - Whether the request goes to the site.
 * @param origin - The origin of the request reaching `fetch`.
 * @param credentials - Its credentials mode.
 * @param cookieOrigins - The origins of `withForwardedCookies`.
 * @returns `true` when the cookies go both ways.
 */
function forwardsTo(site: boolean, origin: string, credentials: RequestCredentials, cookieOrigins: readonly string[]): boolean {
  return site ? credentials !== 'omit' : credentials === 'include' && cookieOrigins.includes(origin);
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
 * Resolves the URL of a request on the server, as the browser does on the page: a relative one is of the site, taken to
 * the origin the server reaches it by.
 *
 * N.B. Deliberate: what is relative is told by the resolution, never by `URL.canParse(url)`: `https:host/path`, without
 * slashes, is an absolute URL alone and a path of the page on a site with that scheme. An application checking the origin
 * of an URL it receives, as the browser reads it, would have the server send the request to a host it refuses.
 *
 * @param url - The URL, as the request gives it.
 * @param page - The page.
 * @param own - The origin the server reaches the site by, `undefined` when none is known.
 * @param loaded - The origin the browser loads the page from, `undefined` when none is known.
 * @returns The absolute URL.
 * @throws For a relative URL without an origin of the site, and for one that is not valid.
 */
function serverUrl(url: string, page: ServerPage, own: string | undefined, loaded: string | undefined): URL {
  const absolute = URL.parse(url, 'http://page.invalid');
  if (absolute?.href === URL.parse(url, 'https://page.invalid')?.href) {
    // Neither reads one that is not valid, which throws
    return absolute ?? new URL(url);
  }

  if (own === undefined) {
    throw new Error(`@xaendar/http: the server resolves the relative URL "${url}" against the origin of the site, which the project does not give: set "ssr.origin" in xaendar.json, or give provideHttp(withServerOrigin('https://…'))`);
  }

  const base = new URL(page.base, loaded ?? own);
  let resolved = new URL(url, base);
  if (loaded === undefined) {
    // The scheme of the site is not known: `https:host/path` is read as a page on https does, a path
    base.protocol = resolved.protocol;
    resolved = new URL(url, base);
  }

  if (resolved.origin !== base.origin) {
    return resolved;
  }

  // Part by part: resolved again, a path starting with two slashes would name a host
  const target = new URL(own);
  target.pathname = resolved.pathname;
  target.search = resolved.search;
  target.hash = resolved.hash;
  return target;
}
