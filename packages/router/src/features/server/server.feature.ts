import type { RouteRecord } from '../../models/route-record/route-record.model';
import { PAGE, START, type Router } from '../../models/router/router.model';
import type { GuardTrace } from '../../types/guard-trace.type';
import type { MaybeAsync } from '../../types/guard.type';
import type { ServerPage } from '../../types/server-page.type';
import { isNotFound } from '../../utils/not-found/not-found.utils';

/**
 * The headers telling a cache whether to keep a page, lowercased: `Cache-Control`, and the ones read in its place, by a CDN
 * (`CDN-Cache-Control` and the ones with the name of a vendor, RFC 9213, `Surrogate-Control`, the `Edge-Control` of
 * Akamai) or by nginx (`X-Accel-Expires`).
 */
const CACHE_HEADER = /^(?:(?:.+-)?cache-control|surrogate-control|edge-control|x-accel-expires)$/;
/**
 * The values of those headers by which no cache gives the page to others: `private`, `no-store`, and the `0` of
 * `X-Accel-Expires`, whose value is a time.
 */
const PRIVATE = /(?:^|,)\s*(?:private|no-store|0)\s*(?:,|$)/i;

/**
 * Extends the router with the rendering of the page of a request on the server: applied by `provideRouter` wherever the
 * code may run on the server (see `SERVER`), never in the bundle of the browser of an application the plugin of
 * `@xaendar/build-tools` builds.
 *
 * @param Base - The class of the router.
 * @returns The class rendering the page of a request.
 */
export function served(Base: typeof Router): typeof Router {
  return class ServedRouter extends Base {
    /**
     * Whether a guard told what the page of the request shows.
     */
    private _asked = false;
    /**
     * How deep the innermost route whose guard was called for the visitor asking the page is, 0 for a route of the table
     * and for none: a header letting a cache keep the page counts from there down (see `_headersOf`).
     */
    private _guardedDepth = 0;
    /**
     * The headers {@link _announceCache} wrote into the page before the preloads, which are not the ones of its response
     * yet.
     */
    private readonly _announced: Record<string, string> = {};

    /**
     * Calls a guard or a preload, remembering that the page is the one a guard let this visitor see, and which route the
     * guard is of.
     */
    protected override _call<Value>(kind: GuardTrace['kind'], record: RouteRecord, url: string, call: () => MaybeAsync<Value>, name?: string): MaybeAsync<Value> {
      if (kind !== 'preload') {
        this._asked = true;
        // written by `xd prerender`, for no visitor, the page is the same for everyone
        if (this._server?.request) {
          let depth = 0;
          for (let above = record.parent; above; above = above.parent) {
            depth++;
          }

          this._guardedDepth = Math.max(this._guardedDepth, depth);
        }
      }

      return super._call(kind, record, url, call, name);
    }

    /**
     * Shows the URL of the request: at once, the table of a router without `withGuards()` having no guard.
     *
     * @param _page - The page.
     * @param url - The URL of the request.
     * @returns `false`: no guard refused the URL.
     */
    protected override async _serve(_page: ServerPage, url: URL): Promise<boolean | undefined> {
      await this._commit(url, undefined, false);
      return false;
    }

    /**
     * Starts the router from the document whose root starts it: a document of a page `@xaendar/ssr` renders holds the
     * request (see `ServerPage`), and the router renders its route once (see `_startOnServer`), following no
     * navigation; any other document starts it as in a browser.
     *
     * @param owner - The document.
     * @returns A promise fulfilled once the route is rendered, `undefined` when already started.
     */
    public override [START](owner: Node | undefined): Promise<void> | undefined {
      const page = (owner as Partial<Record<typeof PAGE, ServerPage>> | undefined)?.[PAGE];
      if (page?.url === undefined) {
        return super[START](owner);
      }

      this._checkTable();
      return this._document ? undefined : this._startOnServer(owner!, page, page.url);
    }

    /**
     * Renders the route of the request of a page on the server: the URL guarded as the first one of a browser, its classes
     * loaded, its values preloaded, with the base of the page, then the response written into the page (see
     * `_respond`). A redirection renders no route: the page answers it. An URL out of the base renders none and answers 404.
     * The guards get the signal of the page, aborting with the rendering.
     *
     * @param owner - The document of the page.
     * @param page - The page.
     * @param target - The URL of the request.
     * @returns A promise fulfilled once the route is rendered, rejected with what a guard throws without error page.
     */
    private async _startOnServer(owner: Node, page: ServerPage, target: string): Promise<void> {
      this._document = owner;
      this._server = page;
      const response = this._response = { status: undefined, headers: new Headers() };
      // what the entry set stays as it wrote it, read before the routes add theirs
      const own = namesOf(page);
      const base = new URL(page.base, this._origin).pathname;
      this._base = base.slice(0, base.lastIndexOf('/') + 1);
      const url = new URL(target, this._origin);
      if (this._pathOf(url) === undefined) {
        page.status ??= 404;
        return;
      }

      const pending = this._begin(url, 'initial');
      try {
        let blocked: boolean | undefined;
        try {
          try {
            blocked = await this._serve(page, url);
          } finally {
            // written again for the page shown, which may be an error page
            for (const name in this._announced) {
              delete page.headers![name];
            }
          }

          if (blocked !== undefined) {
            this._respond(page, blocked);
          }
        } finally {
          // whatever the URL answers, a redirect included (a start rejected leaves them on the page, whose cookies alone are sent)
          writeHeaders(page, response.headers, own);
          if (page.request && response.headers.has('set-cookie')) {
            keepForVisitor(page);
          }

          // decided by a guard for the cookies of a request, a cache keeping it would give what this visitor sees to
          // another one, a browser to who moves back after a logout
          if (this._asked && page.request && !namesOf(page).has('cache-control')) {
            page.headers = { ...page.headers, 'cache-control': 'no-store' };
          }
        }
      } finally {
        this._end(pending);
      }
    }

    /**
     * Writes into the page, before the preloads of its routes run, the headers for the caches (`Cache-Control`,
     * `CDN-Cache-Control`) it is sent with once they show: the ones of its guards, else of the innermost route giving
     * them. What the preloads call reads there whether the page may reach other visitors: the `HttpClient` of
     * `@xaendar/http` then forwards no cookie, which would have their values, written for this visitor, kept for everyone.
     *
     * None once a guard has written a cookie, which makes the page the one of its visitor (see {@link keepForVisitor}).
     *
     * @param records - The routes the page shows, their guards passed.
     */
    protected override _announceCache(records: readonly RouteRecord[]): void {
      if (this._response!.headers.has('set-cookie')) {
        return;
      }

      const page = this._server!;
      const own = namesOf(page);
      const announce = (name: string, value: string): void => {
        if (CACHE_HEADER.test(name) && !own.has(name)) {
          this._announced[name] = value;
        }
      };
      for (const [name, value] of this._headersOf(records)) {
        announce(name, value);
      }

      this._response!.headers.forEach((value, name) => announce(name, value));
      if (Object.keys(this._announced).length) {
        page.headers = { ...page.headers, ...this._announced };
      }
    }

    /**
     * Gives the headers of the routes a page shows, outermost first. The ones for the caches (see `CACHE_HEADER`) are
     * left out for a route above one whose guard was called for the visitor: `public`, given to a section whose pages are
     * the same for everyone, would have a shared cache give the page the guard let one visitor see to whoever asks next.
     * The route guarded, or one below it, gives its own.
     *
     * @param records - The routes.
     * @returns The name of each header, lowercased, and its value.
     */
    private _headersOf(records: readonly RouteRecord[]): (readonly [name: string, value: string])[] {
      return records.flatMap(({ route }, depth) => Object.entries(route.headers ?? {})
        .map(([name, value]) => [name.toLowerCase(), value as string] as const)
        .filter(([name]) => depth >= this._guardedDepth || !CACHE_HEADER.test(name)));
    }

    /**
     * Writes the status of the response of a page rendered on the server, unless its entry did: the one a guard or a
     * preload gave its `response`, else 404 for an error page of
     * `notFound()`, 500 for another one, 403 for an URL a guard refused, 404 for an URL no route matches, else the `status`
     * of the innermost route matched declaring one, 200 by default. The `headers` of the routes shown are added to the
     * ones of the page, the innermost winning but for `Vary` and `Set-Cookie`, which add up (see `addHeader`), whatever
     * the status: none for an error page nor an URL refused.
     *
     * @param page - The page.
     * @param blocked - Whether a guard refused the URL.
     */
    private _respond(page: ServerPage, blocked: boolean): void {
      const { failure, match } = this._state.get();
      if (!failure && !blocked) {
        // by name without case, as a response reads them: `cache-control` of a route and `Cache-Control` of another are
        // one. What the entry set for a name stays, as it wrote it
        const own = namesOf(page);
        let headers: Record<string, string | string[]> | undefined;
        for (const [name, value] of this._headersOf(match.records)) {
          if (sendable(name, own)) {
            addHeader(headers ??= { ...page.headers }, name, value, own);
          }
        }

        page.headers = headers ?? page.headers;
      }

      if (page.status !== undefined) {
        return;
      }

      if (this._response!.status !== undefined) {
        page.status = this._response!.status;
      } else if (failure) {
        page.status = isNotFound(failure.error) ? 404 : 500;
      } else if (blocked) {
        page.status = 403;
      } else if (!match.records.length) {
        page.status = 404;
      } else {
        page.status = 200;
        for (let i = match.records.length - 1; i >= 0; i--) {
          const { status } = match.records[i].route;
          if (status !== undefined) {
            page.status = status;
            break;
          }
        }
      }
    }
  };
}

/**
 * Tells whether a header is one the server writes itself for a page it renders, which no route nor guard gives: the
 * page is always HTML, and its `Location` is the one of a redirect.
 *
 * @param name - The name of the header, lowercased.
 * @returns Whether the server writes it.
 */
function ownedByServer(name: string): boolean {
  return name === 'content-type' || name === 'location';
}

/**
 * Reads the names of the headers a page holds, lowercased: the ones its entry set, read before the router adds any.
 *
 * @param page - The page.
 * @returns The names.
 */
function namesOf(page: ServerPage): ReadonlySet<string> {
  return new Set(Object.keys(page.headers ?? {}).map(name => name.toLowerCase()));
}

/**
 * Tells whether a header a route or a guard gives is sent: never one the server writes itself (the type of the
 * headers of a route refuses them in their usual cases only), nor one the entry set, but the ones holding a list,
 * which are added to its own.
 *
 * @param name - The name of the header, lowercased.
 * @param own - The names of the headers the entry set, lowercased.
 * @returns Whether it is sent.
 */
function sendable(name: string, own: ReadonlySet<string>): boolean {
  return !ownedByServer(name) && (name === 'vary' || name === 'set-cookie' || !own.has(name));
}

/**
 * Adds a header to the ones of a page, over the one of that name given before (a route above, then the guards): the
 * last value wins, but for the two headers that hold a list. `Vary` names what the page varies with, each source
 * adding its own: the fields are united, once each whatever their case, `*` alone when one gives it. Each
 * `Set-Cookie` is a cookie of its own: all are kept, in an array. Both are added to what the entry set too, under the
 * name as it wrote it.
 *
 * @param headers - The headers of the page, changed.
 * @param name - The name of the header, lowercased, {@link sendable}.
 * @param value - Its value.
 * @param own - The names of the headers the entry set, lowercased.
 */
function addHeader(headers: Record<string, string | string[]>, name: string, value: string, own: ReadonlySet<string>): void {
  const key = own.has(name) ? Object.keys(headers).find(held => held.toLowerCase() === name)! : name;
  const held = headers[key] ?? [];
  if (name === 'set-cookie') {
    headers[key] = [held, value].flat();
  } else if (name === 'vary') {
    const fields = new Map<string, string>();
    for (const field of [held, value].flat().join(',').split(',')) {
      const trimmed = field.trim();
      if (trimmed && !fields.has(trimmed.toLowerCase())) {
        fields.set(trimmed.toLowerCase(), trimmed);
      }
    }

    headers[key] = fields.has('*') ? '*' : [...fields.values()].join(', ');
  } else {
    headers[key] = value;
  }
}

/**
 * Writes the headers the guards and the preloads gave the response into the page, over the ones of its routes: by
 * name without case, the ones the entry set kept as it wrote them, `Vary` and `Set-Cookie` added to the ones of the
 * routes and of the entry (see {@link addHeader}).
 *
 * @param page - The page.
 * @param given - The headers of `GuardContext.response`.
 * @param taken - The names of the headers the entry set, lowercased.
 */
function writeHeaders(page: ServerPage, given: Headers, taken: ReadonlySet<string>): void {
  let headers: Record<string, string | string[]> | undefined;
  // as a response iterates them: lowercased, one entry per cookie
  for (const [name, value] of given) {
    if (sendable(name, taken)) {
      addHeader(headers ??= { ...page.headers }, name, value, taken);
    }
  }

  page.headers = headers ?? page.headers;
}

/**
 * Keeps for its visitor a page sent with a cookie a guard or a preload wrote, the session it renews for one: a cache
 * keeping the page would give that cookie to whoever asks next. When a header, of a route, a guard or the entry, lets
 * one keep it, the headers for the caches (see `CACHE_HEADER`) are replaced by `no-store`.
 *
 * @param page - The page, answering a request, the headers of its response written, that cookie among them.
 */
function keepForVisitor(page: ServerPage): void {
  const headers = Object.entries(page.headers!);
  const kept = headers.filter(([name]) => !CACHE_HEADER.test(name.toLowerCase()));
  if (headers.some(([name, value]) => CACHE_HEADER.test(name.toLowerCase()) && !PRIVATE.test(String(value)))) {
    page.headers = { ...Object.fromEntries(kept), 'cache-control': 'no-store' };
  }
}
