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
      const base = new URL(page.base, this._origin).pathname;
      this._base = base.slice(0, base.lastIndexOf('/') + 1);
      const url = new URL(target, this._origin);
      if (this._pathOf(url) === undefined) {
        page.status ??= 404;
        return;
      }

      const pending = this._begin(url, 'initial');
      try {
        const blocked = await this._serve(page, url);
        if (blocked === undefined) {
          return;
        }

        this._respond(page, blocked);
      } finally {
        this._end(pending);
      }
    }



    /**
     * Writes the status of the response of a page rendered on the server, unless its entry did: 404 for an error page of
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
            (headers ??= {})[name.toLowerCase()] = route.headers[name];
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

      if (failure) {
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
