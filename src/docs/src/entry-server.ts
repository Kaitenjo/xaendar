import type { RenderedPage } from '@xaendar/common';
import { loadSignals } from '@xaendar/signals';
import { loadServerDom } from '@xaendar/ssr/dom';

loadSignals();
loadServerDom();

// The server DOM first, then the router and the components, imported once it is installed
const { provideRoot } = await import('@xaendar/di');
const { defineRouterOutlet, provideRouter } = await import('@xaendar/router');
const { renderPage } = await import('@xaendar/ssr');
const { I18nService } = await import('./core/i18n/i18n.service');
const { RouterService } = await import('./core/router/router.service');
const { prerenderParams, routerFeatures, routes } = await import('./core/routes/docs.routes');
const { DocsAppComponent } = await import('./shell/docs-app/docs-app.xd.component');

/*
  Each page is rendered in a document of its own, whose root creates its own router, started on the URL of the page,
  and its own services: the texts and the modules of the pages, loaded by the guards of the routes, are shared by every
  page
*/
await provideRoot([...provideRouter(routes, ...routerFeatures), RouterService, I18nService]);
defineRouterOutlet();

/**
 * The time a page may take to render before the server gives up on it.
 */
const RENDER_TIMEOUT = 10_000;

/**
 * Renders the page of a URL on the server: its HTML, its status (404 for a path of no page), its title and its head.
 *
 * @param url - The path of the page, with its query string.
 * @returns The page.
 */
export function render(url: string): Promise<RenderedPage> {
  return renderPage(DocsAppComponent, undefined, { url, signal: AbortSignal.timeout(RENDER_TIMEOUT) });
}

// Read by xd prerender, with "prerender": true
export { prerenderParams, routes };
