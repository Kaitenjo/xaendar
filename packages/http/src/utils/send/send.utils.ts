import type { HttpNext } from '../../types/http-interceptor.type';
import type { HttpScope } from '../../types/http-scope.type';
import type { ServerPage } from '../../types/server-page.type';
import { DEV, SERVER, SITE_ORIGIN } from '../build-flags/build-flags.utils';
import { credentialsOf } from '../credentials/credentials.utils';
import { isTransferable, varies, type ReachedRequest } from '../is-transferable/is-transferable.utils';
import { addCookies } from '../page-cookies/page-cookies.utils';
import type { PreparedRequest } from '../request/request.utils';
import { pageOf } from '../server-page/server-page.utils';
import { isShared, keepForVisitor } from '../shared-page/shared-page.utils';

/**
 * The key of the mark, on `globalThis`, that the server rendering of the development server of `@xaendar/build-tools`
 * sets before it renders a page: the origin that server listens on, or `true` when it does not know it.
 *
 * N.B. Deliberate: not {@link DEV} alone, which a build tells by its mode (`vite build --mode staging` is not
 * `production`) and with which a server answering the public would trust the origin of the request.
 */
const DEV_SERVER = /* @__PURE__ */ Symbol.for('xaendar.devServer');

/**
 * The header marking the requests a page sends to the site while the server renders it: one no API answers reaches the
 * server of the pages (`createRequestHandler` of `@xaendar/common/node`, the development server), which would render
 * another page sending it again, endlessly.
 */
const PAGE_REQUEST = 'x-xaendar-page';

/**
 * What the abort of a request goes through, held as long as the response, or the signal given to `fetch`, is.
 *
 * N.B. Deliberate: a request holds the signals it follows weakly, and nothing else holds the ones between the signal of
 * the caller and `fetch` (the requests the interceptors copied, the signal joining them): in the engine of Safari and in
 * Node 22 and 24 a garbage collection would lose the abort, leaving who waits for the answer without any. By the signal
 * on the server alone, where nothing else holds the response whose body an interceptor gives in one of its own. Never by
 * listening to the signal of the caller, which may last as long as the application and would hold every request.
 */
const HELD = new WeakMap<object, readonly unknown[]>();

/**
 * What {@link send} gives: the response, and on the server whether its value may be written into the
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
 * Sends a prepared request through the interceptors of the document, then `fetch` (see `HttpClient`).
 *
 * @param http - What the requests of the document are sent with.
 * @param request - The request.
 * @param signal - Aborts it.
 * @returns A promise of the response and of what tells whether its value may be written into the page.
 * @throws When the server cannot resolve a relative URL.
 */
export async function send(http: HttpScope, request: PreparedRequest, signal: AbortSignal | undefined): Promise<Sent> {
  const { document, intercept } = http;
  const page = SERVER ? pageOf(document) : undefined;
  const { origin: serverOrigin, cookieOrigins } = http.options;
  let url: URL;
  const signals = signal ? [signal] : [];
  // On the server: the origin the browser loads the page from, the one relative URLs are resolved against (the same
  // without withServerOrigin), the languages of the visitor of the page
  let loaded: string | undefined;
  let own: string | undefined;
  let language: string | null | undefined;
  if (SERVER && page) {
    const devOrigin = devServerOrigin();
    loaded = devOrigin === undefined ? SITE_ORIGIN : requestOrigin(page) ?? devOrigin;
    // N.B. Deliberate: never the origin of the request, on the development server too: its `Host` header, which anyone
    // reaching that server writes, would have it ask any address of its network and show the answer
    own = serverOrigin ?? devOrigin ?? SITE_ORIGIN;
    url = serverUrl(request.url, page, own, loaded);
    language = page.request?.headers.get('accept-language');
    signals.push(http.over!);
    if (page.signal) {
      signals.push(page.signal);
    }
  } else {
    url = new URL(request.url, document.baseURI);
  }

  const joined = signals.length > 1 ? AbortSignal.any(signals) : signals[0];
  // `duplex` required by fetch for a body that is a stream, ignored for any other
  const sent = new Request(url, { method: request.method, headers: request.headers as [string, string][], body: request.body, credentials: request.credentials, signal: joined, duplex: 'half' } as RequestInit);
  // An interceptor may call `next` again: the answer it gives may hold what any of them received
  const reached: ReachedRequest[] = [];
  const held: unknown[] = [signals, joined, sent];
  /**
   * Calls `fetch` with a signal following the ones the request is aborted by and the one of the `Request`, to which an
   * interceptor may have given its own.
   *
   * N.B. The referrer and its policy are given again: called with options, `fetch` takes the ones of the page in place of
   * the ones of the `Request`, and an interceptor asking for `no-referrer` would send the address of the page.
   */
  const fetchHeld = async (reaching: Request): Promise<Response> => {
    const following = signals.length > 0 ? AbortSignal.any([reaching.signal, ...signals]) : reaching.signal;
    held.push(reaching, following);
    if (SERVER) {
      HELD.set(following, held);
    }

    const response = await fetch(reaching, { signal: following, referrer: reaching.referrer, referrerPolicy: reaching.referrerPolicy });
    HELD.set(response, held);
    return response;
  };
  // N.B. Every step is async: what one throws rejects the `next` of the interceptor before it, whose `finally` runs
  const last: HttpNext = async reaching => {
    if (SERVER && page) {
      // N.B. Deliberate: the cookie added to the request reaching fetch, after the interceptors, whose URL decides it:
      // an interceptor sending the request elsewhere (`new Request(other, request)` keeps its headers) would carry it
      const { origin, site, cookie, signed, credentialed, exchanged, due } = credentialsOf(reaching, page, own, loaded, cookieOrigins);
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
      const follows = !spoken && !shared && (site || cookieOrigins.includes(origin));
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

        held.push(reaching);
        reaching = new Request(reaching, { headers });
      }

      const response = await fetchHeld(reaching);
      if (follows && language && varies(response, 'accept-language')) {
        keepForVisitor(page, reaching.url, 'an Accept-Language header of its own');
      }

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

    return fetchHeld(reaching);
  };

  const isCredentialed = SERVER && page ? (intercepted: Request): boolean => {
    // The cookies a shared page keeps back count too: it may still become the page of its visitor (`keepForVisitor`)
    const { credentialed, due } = credentialsOf(intercepted, page, own, loaded, cookieOrigins);
    return credentialed || due;
  } : undefined;
  const response = await (intercept ? intercept(last, held, isCredentialed) : last)(sent);
  return { response, transferable: SERVER && page ? () => reached.every(one => isTransferable(page, response, one)) : undefined };
}

/**
 * Gives the origin the development server rendering the page listens on, `undefined` everywhere else.
 *
 * @returns The origin.
 */
function devServerOrigin(): string | undefined {
  const mark = DEV && (globalThis as Record<symbol, unknown>)[DEV_SERVER];
  return typeof mark === 'string' ? mark : undefined;
}

/**
 * Gives the origin of the request of a page, which its `Host` header names: read on the development server alone, as the
 * one the browser loads the page from, never as one to send a relative URL to.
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
