import { extname } from 'node:path';
import { type RenderedPage, toRenderedPage } from '../../utils/rendered-page/rendered-page.util';
import { toSameOriginPath } from '../../utils/url/url.util';
import { CONTENT_TYPES, decodePath, openBuildFile, readPrerendered, sendBuildFile } from '../build-file/build-file.util';
import { createDestinationFinder } from '../destination/destination.util';
import { answerPage, createFailedPage, reportFailedPage } from '../page-answer/page-answer.util';
import { FailedPage } from '../failed-page/failed-page.model';
import { createRequestQueue } from '../request-queue/request-queue.util';
import type { Destination } from '../types/destination.type';
import type { RequestHandlerOptions } from '../types/request-handler-options.type';
import type { RequestHandler } from '../types/request-handler.type';

/**
 * The header `@xaendar/http` marks with the requests a page sends to its site while the server renders it.
 */
const PAGE_REQUEST = 'x-xaendar-page';

/**
 * Creates the function answering the requests of an application rendered on the server, in production, from the folder `xd build`
 * wrote: the server of `xd new --ssr` gives it to `createServer` of `node:http`.
 *
 * A page `xd prerender` wrote, listed by the `prerendered.json` of the build of the server, is answered with its file, its status
 * and its headers, for a request of its exact path and query string. The other files of the build of the browser are served as
 * they are, but the template of the pages and the files `xd prerender` wrote, whatever the path reading them (`/Index.html` on a
 * file system ignoring the case of a name). Any other path is a page, a dot in it included (`/users/john.doe`), but for the
 * extensions of the files of a build (`.js`, `.css`…), which get a 404, or a 500 when the server cannot read them (no file
 * descriptor left). A file is sent as fast as the visitor reads it, or the part of it a `Range` header asks for, and not sent
 * again to a browser holding it unchanged (304).
 *
 * A page is rendered by the `render(url, request)` the entry built for the server exports, which gives its HTML or a
 * {@link RenderedPage}, in place of `<!--xd-ssr-->` in the template, the copy of `index.html` `xd build` writes into the build of the
 * server (the `index.html` of the build of the browser without one, as in a build of Vite alone). `url` is the path of the
 * request with its query string, on the origin of any base it is resolved against. The pages are below the `<base href>` of the
 * template ({@link getBasePath}): with `/shop/`, `/shop` answers a redirect to `/shop/` (308) and the page of any other path is a
 * 404. The request of a page the server renders (`httpRequest()`), which reaches the pages when no API answers its path, gets a
 * 404 too, written on the console: its page would send it again, endlessly. A page failing to render gets `fallback` with a 500, and the cookies it had set.
 * A visitor leaving aborts the signal of their request. The requests of a connection are answered one at a time.
 *
 * In a project with `i18n`, `i18n.json` tells where the pages of each language are. With a build for each, the entry of a language
 * runs in a worker thread of its own, started by its first request. With the mode `runtime`, `render(url, request, { locale, base })`
 * gives the page in the language of the request. When the URLs tell the language, `/` answers a redirect (302, `Vary:
 * Accept-Language`) to the one the visitor prefers and `/it` one to `/it/` (308).
 *
 * @param options - The folder of the build and the page of a failure.
 * @returns A promise resolving to the function answering a request, rejecting when the build lacks a file it needs, its template
 * holds no `<!--xd-ssr-->` or its entry exports no `render`.
 *
 * @example
 * ```ts
 * const handler = await createRequestHandler({ dist: resolve(import.meta.dirname, 'dist'), fallback: '<my-app-root></my-app-root>' });
 * startServer(createServer(handler).setTimeout(60_000), 3000);
 * ```
 */
export async function createRequestHandler({ dist, fallback }: RequestHandlerOptions): Promise<RequestHandler> {
  const findDestination = await createDestinationFinder(dist);
  const waitForTurn = createRequestQueue();

  return async (request, response) => {
    if (!await waitForTurn(request, response)) {
      return;
    }

    // The browser reads a file as the type the server gives it, never as a script it looks like
    response.setHeader('X-Content-Type-Options', 'nosniff');
    // The path with its query string, on the origin of any base it is resolved against
    const url = toSameOriginPath(request.url!);
    const { pathname, search } = new URL(url, 'http://localhost');
    let destination: Destination;
    try {
      destination = await findDestination(pathname, search, request.headers);
    } catch (error) {
      console.error(error);
      response.writeHead(500).end();
      return;
    }

    if (destination.status !== undefined) {
      response.writeHead(destination.status, destination.headers).end();
      return;
    }

    const { site, page: target } = destination;
    // A page xd prerender wrote, at the exact path and query string of its route
    const written = target?.prerendered ? site.prerendered.get(url) : undefined;
    if (written) {
      const document = await readPrerendered(site, written.file);
      if (document !== undefined) {
        answerPage(response, target!, { html: '', status: written.status, headers: written.headers }, fallback, document);
        return;
      }
    }

    // A file system may hold a name in any case: logo.SVG
    const extension = extname(decodePath(pathname)).toLowerCase();
    let missing = 404;
    const file = await openBuildFile(site, pathname).catch((error: unknown) => {
      // The server cannot tell whether the build holds it: a page needs no file, and is rendered all the same
      console.error(error);
      missing = 500;
      return undefined;
    });
    if (file) {
      await sendBuildFile(request, response, file, CONTENT_TYPES[extension] ?? 'application/octet-stream');
      return;
    }

    if (!target || (extension !== '.html' && Object.hasOwn(CONTENT_TYPES, extension))) {
      response.writeHead(missing).end();
      return;
    }

    if (request.headers[PAGE_REQUEST] !== undefined) {
      // Anyone may write the header: no cache keeps the answer in place of the page
      response.writeHead(404, { 'Cache-Control': 'no-store' }).end();
      console.error(`@xaendar/common: a page requested ${pathname}, which no API answers: the request reached the server of the pages, which answered it with a 404. Check its URL, the proxy in front of the server, and the origin ssr.origin or withServerOrigin() gives`);
      return;
    }

    // A visitor who left while the files were read: their response tells it no more
    if (response.destroyed) {
      return;
    }

    // The page of this visitor alone, which their cookies may change, unless its route gives another Cache-Control
    response.setHeader('Cache-Control', 'private, no-cache');
    // A visitor leaving aborts the page and its requests
    const left = new AbortController();
    response.once('close', () => left.abort());
    let page: RenderedPage;
    try {
      page = toRenderedPage(await site.render(url, request.headers, left.signal, target.locale));
    } catch (error) {
      if (left.signal.aborted) {
        return;
      }

      const failed = error instanceof FailedPage ? error : undefined;
      reportFailedPage(request, failed ? failed.error : error);
      page = createFailedPage(target, fallback, failed?.cookies);
    }

    answerPage(response, target, page, fallback);
  };
}
