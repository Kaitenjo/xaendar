import { PAGE, START, type Router } from '../../models/router/router.model';
import type { ServerPage } from '../../types/server-page.type';
import { isNotFound } from '../../utils/not-found/not-found.utils';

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
      const own = new Set(Object.keys(page.headers ?? {}).map(name => name.toLowerCase()));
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
          blocked = await this._serve(page, url);
          if (blocked !== undefined) {
            this._respond(page, blocked);
          }
        } finally {
          // whatever the URL answers, a redirect included (a start rejected leaves them on the page, which nothing sends)
          writeHeaders(page, response.headers, own);
        }
      } finally {
        this._end(pending);
      }
    }



    /**
     * Writes the status of the response of a page rendered on the server, unless its entry did: the one a guard or a
     * preload gave its `response`, else 404 for an error page of
     * `notFound()`, 500 for another one, 403 for an URL a guard refused, 404 for an URL no route matches, else the `status`
     * of the innermost route matched declaring one, 200 by default. The `headers` of the routes shown are added to the
     * ones of the page, the innermost winning, whatever the status: none for an error page nor an URL refused.
     *
     * @param page - The page.
     * @param blocked - Whether a guard refused the URL.
     */
    private _respond(page: ServerPage, blocked: boolean): void {
      const { failure, match } = this._state.get();
      if (!failure && !blocked) {
        // by name without case, as a response reads them: `cache-control` of a route and `Cache-Control` of another are one
        let headers: Record<string, string> | undefined;
        for (const { route } of match.records) {
          for (const name in route.headers) {
            const lowered = name.toLowerCase();
            // the type refuses them in their usual cases: none is sent in any other
            if (!ownedByServer(lowered)) {
              (headers ??= {})[lowered] = (route.headers as Readonly<Record<string, string>>)[name];
            }
          }
        }

        if (headers) {
          // what the entry set for a name stays, as it wrote it
          for (const name in page.headers) {
            delete headers[name.toLowerCase()];
          }

          page.headers = { ...headers, ...page.headers };
        }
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
 * Writes the headers the guards and the preloads gave the response into the page, over the ones of its routes: by
 * name without case, the ones the entry set kept as it wrote them, each `Set-Cookie` a value of its own.
 *
 * @param page - The page.
 * @param given - The headers of `GuardContext.response`.
 * @param taken - The names of the headers the entry set, lowercased.
 */
function writeHeaders(page: ServerPage, given: Headers, taken: ReadonlySet<string>): void {
  let headers: Record<string, string | string[]> | undefined;
  // as a response iterates them: lowercased, one entry per cookie
  for (const [name, value] of given) {
    if (taken.has(name) || ownedByServer(name)) {
      continue;
    }

    headers ??= {};
    if (name === 'set-cookie') {
      ((headers[name] ??= []) as string[]).push(value);
    } else {
      headers[name] = value;
    }
  }

  if (headers) {
    page.headers = { ...page.headers, ...headers };
  }
}
