import type { SourceFile } from '../../../../core/sources/source-files.utils';

/**
 * The snippet `product-page.xd.component.ts` declaring a resource following the page, shown by the page
 * tools/ssr/streaming and the API reference of core.
 */
export const STREAM_COMPONENT: SourceFile = {
  name: 'product-page.xd.component.ts',
  lang: 'ts',
  code: `import { CustomElement, Property, WebComponent, type InputSignal } from '@xaendar/core';
import { resource } from '@xaendar/reactivity';
import { fetchProduct, fetchReviews } from '../products.api';

/**
 * The page of a product.
 */
@WebComponent({
  selector: 'product-page',
  templateUrl: './product-page.xd.component.html'
})
export class ProductPageComponent extends CustomElement {
  /**
   * The id of the product.
   */
  @Property({ required: true })
  public accessor productId!: InputSignal<string>;
  /**
   * The product: the page waits for it.
   */
  public readonly product = resource(() => this.productId(), ({ params, abortSignal }) => fetchProduct(params, abortSignal), {
    owner: this,
    key: id => \`product:\${id}\`
  });
  /**
   * The reviews, slow to load: they follow the page.
   */
  public readonly reviews = resource(() => this.productId(), ({ params, abortSignal }) => fetchReviews(params, abortSignal), {
    owner: this,
    key: id => \`reviews:\${id}\`,
    stream: true
  });
}`
};

/**
 * The snippet `entry-server.ts` streaming a page, shown by the page tools/ssr/streaming and the API reference of ssr.
 */
export const STREAM_ENTRY: SourceFile = {
  name: 'entry-server.ts',
  lang: 'ts',
  code: `const { renderPage, renderToStream } = await import('@xaendar/ssr');

/**
 * Renders the page of a URL on the server.
 *
 * @param url - The path of the page, with its query string.
 * @param request - The request answered: none when xd prerender renders the page.
 * @returns The page, with the parts following it.
 */
export function render(url: string, request?: Request): Promise<RenderedPage> {
  // xd prerender, which makes no request, writes whole pages
  return (request ? renderToStream : renderPage)(MyAppRootComponent, undefined, { url, request, signal: AbortSignal.timeout(10_000) });
}`
};

/**
 * The snippet `server.ts` sending a page with its parts, shown by the page tools/ssr/streaming and the API reference of
 * common.
 */
export const STREAM_SERVER: SourceFile = {
  name: 'server.ts',
  lang: 'ts',
  code: `import { isRedirectPage, streamPageTemplate, toPageRequest, toRenderedPage, toSameOriginPath } from '@xaendar/common';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { render } from './dist/server/entry-server.js';

const template = await readFile('dist/client/index.html', 'utf8');

createServer(async (request, response) => {
  try {
    const url = toSameOriginPath(request.url ?? '/');
    const page = toRenderedPage(await render(url, toPageRequest(url, request.headers)));
    if (isRedirectPage(page)) {
      response.writeHead(page.status!, { ...page.headers, Location: page.location }).end();
      return;
    }

    // The page at once, then each part when it is ready
    const body = Readable.fromWeb(streamPageTemplate(template, '<!--xd-ssr-->', page) as NodeReadableStream);
    // The status and the headers are the ones of the page: nothing changes them once it is sent
    response.writeHead(page.status ?? 200, { ...page.headers, 'Content-Type': 'text/html; charset=utf-8' });
    // A visitor leaving ends the rendering
    await pipeline(body, response).catch(() => undefined);
  } catch (error) {
    // Unhandled, the error of one page would end the server for every visitor
    console.error(error);
    response.writeHead(500).end();
  }
}).listen(3000);`
};

/**
 * The snippet answering with a page and its parts on a server built on the Fetch API, shown by the page tools/ssr/streaming and
 * the API reference of common.
 */
export const STREAM_FETCH: SourceFile = {
  name: 'handler.ts',
  lang: 'ts',
  code: `import { isRedirectPage, streamPageTemplate, toRenderedPage, toSameOriginPath } from '@xaendar/common';
import { render } from './dist/server/entry-server.js';

export async function answer(request: Request, template: string): Promise<Response> {
  const page = toRenderedPage(await render(toSameOriginPath(request.url), request));
  const headers = new Headers();
  for (const [name, value] of Object.entries(page.headers ?? {})) {
    // A header sent several times (Set-Cookie) is an array
    for (const one of [value].flat()) {
      headers.append(name, one);
    }
  }

  if (isRedirectPage(page)) {
    headers.set('Location', page.location);
    return new Response(null, { status: page.status, headers });
  }

  headers.set('Content-Type', 'text/html; charset=utf-8');
  return new Response(streamPageTemplate(template, '<!--xd-ssr-->', page), { status: page.status, headers });
}`
};
