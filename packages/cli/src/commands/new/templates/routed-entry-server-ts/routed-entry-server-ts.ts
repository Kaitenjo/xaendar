import { toComponentClassName } from '../../../../utils/component-class-name/component-class-name.utils';

/**
 * Generates the content of `src/entry-server.ts` in a project with a router: as the one of a project without (see
 * `entryServerTs`), and the root of each page starts the router on its URL, with the routes `bootstrap.ts` gives it
 * in the browser. The module exports the table, which `xd prerender` reads with `"prerender": true`.
 *
 * @param componentName - The selector of the root component, which names its folder, its module and its class.
 * @returns The source of `entry-server.ts`.
 */
export function routedEntryServerTs(componentName: string): string {
  const componentClassName = toComponentClassName(componentName);
  return `import type { RenderedPage } from '@xaendar/common';
import { loadSignals } from '@xaendar/signals';
import { loadServerDom } from '@xaendar/ssr/dom';

loadSignals();
loadServerDom();

// The server DOM first, then the router and the components, imported once it is installed
const { provideRoot } = await import('@xaendar/di');
const { defineRouterOutlet, provideRouter } = await import('@xaendar/router');
const { renderPage, renderToStream } = await import('@xaendar/ssr');
const { routes } = await import('./app.routes');
const { ${componentClassName} } = await import('./${componentName}/${componentName}.xd.component');

// The same features as bootstrap.ts: the root of each page starts its own router on the URL of the page
await provideRoot(provideRouter(routes));
defineRouterOutlet();

const RENDER_TIMEOUT = 10_000;

export function render(url: string, request?: Request): Promise<RenderedPage> {
  // xd prerender, which makes no request, writes whole pages
  return (request ? renderToStream : renderPage)(${componentClassName}, undefined, { url, request, signal: AbortSignal.timeout(RENDER_TIMEOUT) });
}

/*
  Read by xd prerender ("prerender": true in the ssr of xaendar.json), which renders every route of the table. The
  \`:name\` segments are filled by the functions this module exports as \`prerenderParams\`, by pattern:
  export const prerenderParams = { '/products/:id': async () => (await listProducts()).map(({ id }) => ({ id })) };
*/
export { routes };
`;
}
