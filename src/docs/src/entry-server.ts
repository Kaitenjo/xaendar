import { provideRoot } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { loadServerDom } from '@xaendar/ssr/dom';

loadSignals();
loadServerDom();

const { I18nService } = await import('./core/i18n/i18n.service');
const { PagesService } = await import('./core/pages/pages.service');
const { RouterService } = await import('./core/router/router.service');
/*
  Each page is rendered in a document of its own, whose root would create services of its own: the services are
  created once and given to the root of every document, with the texts and the first page loaded, since the server
  runs no effect and the outlet renders only a page loaded before it
*/
const router = new RouterService();
const i18n = new I18nService();
const pages = new PagesService();
provideRoot([{ token: RouterService, value: router }, { token: I18nService, value: i18n }, { token: PagesService, value: pages }]);
await Promise.all([i18n.start(router), pages.loadInitialPage(router.path())]);

const { renderToString } = await import('@xaendar/ssr');
const { DocsAppComponent } = await import('./shell/docs-app/docs-app.xd.component');

/**
 * Renders the page of a URL on the server: the HTML replacing `<!--xd-ssr-->` in `index.html`.
 *
 * @param _url - The path of the page, with its query string (`/products/42?ref=mail`), to render the one of a route.
 * @returns The HTML of the root component.
 */
export function render(_url: string): Promise<string> {
  return renderToString(DocsAppComponent);
}
