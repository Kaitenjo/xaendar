import { toComponentClassName } from '../../../../utils/component-class-name/component-class-name.utils';

/**
 * Generates the content of the module rendering a page on the server, `src/entry-server.ts`, whose path the
 * `xaendar.json` of the project declares.
 *
 * It installs the Signal polyfill and the server DOM, then loads `@xaendar/ssr` and the root component on demand: the
 * modules of `@xaendar/core` and of the components need the DOM as soon as they are evaluated, and the ones creating a
 * signal then, as a store, the polyfill, so they must not be imported statically. A page gives up after
 * `RENDER_TIMEOUT`, so that a request never answered (made without a timeout) neither holds the response nor keeps the
 * page in memory: `server.ts` then sends the root component, which the browser renders. `render(url)` gives the page with
 * its response (`renderPage`: status, redirect, title, which `@xaendar/router` sets for the route of the URL), to which
 * `server.ts`, the dev server and `xd prerender` answer.
 *
 * @param componentName - The root component name derived from the project name (e.g. `my-app-root`).
 * @returns The formatted TypeScript source string.
 */
export function entryServerTs(componentName: string): string {
  const componentClassName = toComponentClassName(componentName);
  return `import type { RenderedPage } from '@xaendar/common';
import { loadSignals } from '@xaendar/signals';
import { loadServerDom } from '@xaendar/ssr/dom';

loadSignals();
loadServerDom();

const { renderPage, renderToStream } = await import('@xaendar/ssr');
const { ${componentClassName} } = await import('./${componentName}/${componentName}.xd.component');

/**
 * How long a page may take to render, in milliseconds, before the server gives up on it.
 */
const RENDER_TIMEOUT = 10_000;

/**
 * Renders the page of a URL on the server: the HTML replacing \`<!--xd-ssr-->\` in \`index.html\`, with the status, the
 * redirect and the title of the response. Served below a folder, the application has its path (\`/shop/\`) as the \`base\`
 * of vite.config.ts, as the \`<base href>\` of \`index.html\` and as the \`base\` option here, which the router reads the paths from.
 *
 * @param url - The path of the page, with its query string (\`/products/42?ref=mail\`), which the router renders.
 * @param request - The request answered, which the guards and the preloads of the routes read (cookies, headers):
 *   none when \`xd prerender\` renders the page.
 * @returns The page: its HTML, its status, its redirect and its title.
 */
export function render(url: string, request?: Request): Promise<RenderedPage> {
  // xd prerender, which makes no request, writes whole pages
  return (request ? renderToStream : renderPage)(${componentClassName}, undefined, { url, request, signal: AbortSignal.timeout(RENDER_TIMEOUT) });
}

/*
  With "prerender": true in the ssr of xaendar.json, xd prerender renders every route of the table of @xaendar/router
  this module exports as \`routes\` (export { routes } from './app.routes'), the \`:name\` segments filled by the
  functions it exports as \`prerenderParams\`, by pattern:
  export const prerenderParams = { '/products/:id': async () => (await listProducts()).map(({ id }) => ({ id })) };
*/
`;
}
