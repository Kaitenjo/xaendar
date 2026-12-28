import { toComponentClassName } from '../../../../utils/component-class-name/component-class-name.utils';

/**
 * Generates the content of `src/entry-server.ts` in a project speaking every language in one build (`xd new --i18n runtime`):
 * as the one of a project without `i18n` (see `entryServerTs` and `routedEntryServerTs`), but the catalogs of every language are
 * loaded once, as the module is, before any module of the application is imported, and `render` gives each page the
 * language and the path it is served from, which `server.ts`, the dev server and `xd prerender` choose: pages in two
 * languages are rendered at once.
 *
 * @param componentName - The selector of the root component, which names its folder, its module and its class.
 * @param routed - Whether the project has a router.
 * @returns The source of `entry-server.ts`.
 */
export function runtimeEntryServerTs(componentName: string, routed: boolean): string {
  const componentClassName = toComponentClassName(componentName);
  return `import type { RenderedPage } from '@xaendar/common';
import { loadSignals } from '@xaendar/signals';
import { loadServerDom } from '@xaendar/ssr/dom';
import catalogs from 'virtual:xaendar-i18n';

loadSignals();
loadServerDom();

// The server DOM first, then the packages and the components, imported once it is installed
${routed ? `const { provideRoot } = await import('@xaendar/di');
` : ''}const { startI18n } = await import('@xaendar/i18n');
${routed ? `const { defineRouterOutlet, provideRouter, withBases } = await import('@xaendar/router');
` : ''}const { renderPage, renderToStream } = await import('@xaendar/ssr');

// The catalogs of every language, once for all the pages, before any module of the application is imported
await startI18n(catalogs);
${routed ? `const { routes } = await import('./app.routes');
` : ''}const { ${componentClassName} } = await import('./${componentName}/${componentName}.xd.component');
${routed ? `
// The same features as bootstrap.ts: the root of each page starts its own router on the URL of the page. The language is
// the one render() is given, not one the router enters: withBases() gets no setLocale here
await provideRoot(provideRouter(routes, withBases(catalogs.bases!)));
defineRouterOutlet();
` : ''}
/**
 * How long a page may take to render, in milliseconds, before the server gives up on it.
 */
const RENDER_TIMEOUT = 10_000;

/**
 * Renders the page of a URL on the server, in one of the languages.
 *
 * @param url - The path of the page, with its query string${routed ? ' and the prefix of its language (`/it/products/42?ref=mail`)' : ' (`/products/42?ref=mail`)'}.
 * @param request - The request answered (cookies, headers): none when \`xd prerender\` renders the page.
 * @param options - The \`locale\` of the page, the source one by default, and the \`base\` it is served from.
 * @returns The page: its HTML, its language, its status, its redirect and its title.
 */
export function render(url: string, request?: Request, options?: { locale?: string, base?: string }): Promise<RenderedPage> {
  // xd prerender, which makes no request, writes whole pages
  return (request ? renderToStream : renderPage)(${componentClassName}, undefined, { ...options, url, request, signal: AbortSignal.timeout(RENDER_TIMEOUT) });
}
${routed ? `
/*
  Read by xd prerender ("prerender": true in the ssr of xaendar.json), which renders every route of the table in every
  language. The \`:name\` segments are filled by the functions this module exports as \`prerenderParams\`, by pattern:
  export const prerenderParams = { '/products/:id': async () => (await listProducts()).map(({ id }) => ({ id })) };
*/
export { routes };
` : ''}`;
}
