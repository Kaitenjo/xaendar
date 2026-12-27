import type { SourceFile } from '../../../../core/sources/source-files.utils';

/**
 * The snippet `entry-server.ts` rendering the page of a URL, shown by the API reference of ssr.
 */
export const RENDER_PAGE: SourceFile = {
  name: 'entry-server.ts',
  lang: 'ts',
  code: `import type { RenderedPage } from '@xaendar/common';
import { loadSignals } from '@xaendar/signals';
import { loadServerDom } from '@xaendar/ssr/dom';

loadSignals();
loadServerDom();

const { renderPage } = await import('@xaendar/ssr');
const { AppRoot } = await import('./app-root/app-root.xd.component');

export function render(url: string, request?: Request): Promise<RenderedPage> {
  // The router renders the route of url, and sets the status, the redirection and the title of the page
  return renderPage(AppRoot, undefined, { url, request, signal: AbortSignal.timeout(10_000) });
}`
};

/**
 * The snippet `locale.ts` reading the page of a document on the server, shown by the API reference of ssr.
 */
export const SERVER_PAGE: SourceFile = {
  name: 'locale.ts',
  lang: 'ts',
  code: `import { provideRootInitializer } from '@xaendar/di';
import type { ServerPage } from '@xaendar/ssr';

/**
 * The language of the first segment of the URL, read on the server from the page of the document, in the browser
 * from its location.
 */
export const provideLocale = () => provideRootInitializer(owner => {
  const page = (owner as unknown as Partial<Record<symbol, ServerPage>>)[Symbol.for('xaendar.page')];
  const path = page?.url ?? location.pathname;
  if (!/^\\/(en|it)(\\/|$)/.test(path)) {
    if (page) {
      // Read by renderPage once the page is written
      page.status = 404;
    }
  }
});`
};
