import { getBasePath, getBaseRedirect } from '../base-path/base-path.util';
import { getExtension, isFileExtension } from '../content-type/content-type.util';
import { _readFailedPageCookies, _setCookiesOf } from '../failed-page/failed-page.util';
import { cancelParts, createFailedPage, getPageHead, hasNoBody, OUTLET, PAGE_CACHE_CONTROL, PAGE_REQUEST, reportFailedPage, reportPageRequest, writeDocument } from '../page-answer/page-answer.util';
import { isRedirectPage, type RenderedPage, toRenderedPage } from '../rendered-page/rendered-page.util';
import { toSameOriginPath } from '../url/url.util';

/**
 * The options of `createCloudflareHandler`.
 */
export type CloudflareHandlerOptions = {
  /**
   * The function `src/entry-server.ts` exports, from `dist/server/entry-server.js`.
   */
  readonly render: (url: string, request: Request) => string | RenderedPage | Promise<string | RenderedPage>;
  /**
   * The text of `dist/server/index.html`, which the pages are written into.
   */
  readonly template: string;
  /**
   * The HTML answered with a `500` when a page fails to render: the root component without content, which the browser renders.
   */
  readonly fallback: string;
};

/**
 * What a page is rendered with after its request: the entry of an application with `i18n` reads the language there, which nothing
 * chose. Throwing has its pages fail, telling why, where they would all be in the source language.
 */
const WITHOUT_LANGUAGE = {
  get locale(): never {
    throw new Error('createCloudflareHandler() does not choose the language of a page, which render() reads: serve an application with i18n with the server.ts of xd new --ssr, or give render the locale and the base of its pages yourself');
  }
};

/**
 * Creates the `fetch` of a Cloudflare Worker rendering the pages of an application, from what `xd build` wrote. Cloudflare serves the
 * files of `dist/client` by itself, the pages `xd prerender` wrote included, and calls the Worker for any other path.
 *
 * It follows the rules of `createRequestHandler` of `@xaendar/common/node`. The path of a file the build does not hold (`.js`, `.css`…)
 * is a 404, any other one a page, rendered below the `<base href>` of the template, a 404 out of it. A page is answered with its
 * status, its headers and its redirect, its parts as they are ready, ended when the visitor leaves; one failing is written on the
 * console and answered with `fallback`, a 500 and the cookies it had set.
 *
 * It does not choose the language of a page: an application with `i18n` in its `xaendar.json` needs the `server.ts` of `xd new --ssr`.
 * The pages of a build holding every language are answered with a 500 telling so, rather than all in the source language.
 *
 * @param options - The function rendering a page, the template of the pages and the page of a failure.
 * @returns The function answering a request, which never rejects. Creating it throws for a template without `<!--xd-ssr-->`.
 *
 * @example
 * ```js
 * import { createCloudflareHandler } from '@xaendar/common';
 * import { render } from './dist/server/entry-server.js';
 * import template from './dist/server/index.html';
 *
 * export default {
 *   fetch: createCloudflareHandler({ render, template, fallback: '<my-app-root></my-app-root>' })
 * };
 * ```
 */
export function createCloudflareHandler({ render, template, fallback }: CloudflareHandlerOptions): (request: Request) => Promise<Response> {
  if (!template.includes(OUTLET)) {
    throw new Error(`The template of createCloudflareHandler() holds no ${OUTLET}: give it the text of dist/server/index.html, and keep the comments of the page if it is minified`);
  }

  const base = getBasePath(template);
  const renderPage: (url: string, request: Request, options: typeof WITHOUT_LANGUAGE) => ReturnType<typeof render> = render;

  return async request => {
    const url = toSameOriginPath(request.url);
    const { pathname, search } = new URL(url, 'http://localhost');
    const location = getBaseRedirect(pathname, search, base);
    if (location !== undefined) {
      return new Response(null, { status: 308, headers: { Location: location } });
    }

    // Cloudflare answers the files the build holds before the Worker
    if (!pathname.startsWith(base) || isFileExtension(getExtension(pathname))) {
      return new Response(null, { status: 404 });
    }

    if (request.headers.has(PAGE_REQUEST)) {
      reportPageRequest(pathname);
      // Anyone may write the header: no cache keeps the answer in place of the page
      return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
    }

    let page: RenderedPage;
    try {
      page = toRenderedPage(await renderPage(url, request, WITHOUT_LANGUAGE));
    } catch (error) {
      if (request.signal.aborted) {
        // Nobody reads it: the status Cloudflare itself logs for a visitor who left
        return new Response(null, { status: 499 });
      }

      reportFailedPage(url, error);
      page = createFailedPage(fallback, _readFailedPageCookies(request));
    }

    try {
      return createPageResponse(request, template, page);
    } catch (error) {
      reportFailedPage(url, error);
      cancelParts(page.stream);
      return createPageResponse(request, template, createFailedPage(fallback, _setCookiesOf(page.headers)));
    }
  };
}

/**
 * Creates the response of a page. Throws for a document that cannot be written, and for a status or a header no response can have.
 *
 * @param request - The request of the page.
 * @param template - The template of the pages.
 * @param page - The page.
 * @returns The response.
 */
function createPageResponse(request: Request, template: string, page: RenderedPage): Response {
  const { status, headers } = getPageHead(page);
  const list = new Headers({ 'X-Content-Type-Options': 'nosniff', 'Cache-Control': PAGE_CACHE_CONTROL });
  for (const name of Object.keys(headers)) {
    list.delete(name);
    for (const value of [headers[name]].flat()) {
      list.append(name, value);
    }
  }

  // A status refused throws here, before the document reads the parts of the page
  const head = new Response(null, { status, headers: list });
  if (isRedirectPage(page)) {
    return head;
  }

  const body = writeDocument(template, page);
  if (!hasNoBody(request.method, status)) {
    return new Response(body, head);
  }

  typeof body === 'string' || cancelParts(body);
  return head;
}
