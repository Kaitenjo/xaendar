import type { RenderedPage } from '@xaendar/common';
import { loadSignals } from '@xaendar/signals';
import { loadServerDom } from '@xaendar/ssr/dom';
import catalogs from 'virtual:xaendar-i18n';

loadSignals();
loadServerDom();

const { provideRoot } = await import('@xaendar/di');
const { startI18n } = await import('@xaendar/i18n');
const { defineRouterOutlet, provideRouter, withBases } = await import('@xaendar/router');
const { renderPage, renderToStream } = await import('@xaendar/ssr');

// On the server it loads the catalog of every language, once for all the pages
await startI18n(catalogs);
const { routes } = await import('./app.routes');
const { ShopRootComponent } = await import('./shop-root/shop-root.xd.component');

// No setLocale here: render() is given the language of each page
await provideRoot(provideRouter(routes, withBases(catalogs.bases!)));
defineRouterOutlet();

export function render(url: string, request?: Request, options?: { locale?: string, base?: string }): Promise<RenderedPage> {
  // xd prerender, which makes no request, writes whole pages
  return (request ? renderToStream : renderPage)(ShopRootComponent, undefined, { ...options, url, request, signal: AbortSignal.timeout(10_000) });
}

export { routes };
